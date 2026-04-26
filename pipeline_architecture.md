# Arhitectura Comprehensivă a Sistemului Hibrid de Extragere a Obiectelor Terapeutice (Aphasia App)

Acest document reprezintă Specificația Tehnică și de Sistem (System Design Document) completă pentru pipeline-ul hibrid implementat în `ultimate_pipeline.py`. 

Sistemul rezolvă problema complexă a extragerii semantice a obiectelor (Segmentation & Recognition) combinând flexibilitatea și raționamentul clinic al unui LLM (Claude Vision) cu precizia și viteza zero-shot a modelelor specializate on-device (Grounding DINO, SAM 2, OpenCLIP).

---

## 1. Arhitectura de Ansamblu (High-Level Diagram)

```text
[Input: Imagine + Persona] 
       │
       ▼
┌──────────────────────────────────────┐
│ PASUL 1: SEMANTIC PLANNING (CLAUDE)  │ --- (Call API Anthropic)
│ Generare prompt-uri terapeutice      │
└──────────────────────────────────────┘
       │ [JSON: Array of search_terms]
       ▼
┌──────────────────────────────────────┐
│ PASUL 2: LOCALIZATION (DINO)         │ --- (Local: Swin-B / Base)
│ Extragere Bounding Boxes brute       │
└──────────────────────────────────────┘
       │ [Tensors: boxes(N, 4), scores(N)]
       ▼
┌──────────────────────────────────────┐
│ PASUL 3: SEGMENTATION (SAM 2)        │ --- (Local: Hiera-Large)
│ Generare Măști Binare (Pixel-perfect)│
└──────────────────────────────────────┘
       │ [Tensors: masks(N, H, W)]
       ▼
┌──────────────────────────────────────┐
│ PASUL 4: STRICT CROP & FEATHERING    │ --- (OpenCV + PIL)
│ Optimizare vizuală pentru UI         │
└──────────────────────────────────────┘
       │ [Imagini: RGBA, Gaussian Blur 1.5px]
       ▼
┌───────────────────────────────────────┐
│ PASUL 5A: FAST-FILTER (OPENCLIP)      │ --- (Local: ViT-L-14)
│ Auto-Validare (>0.28) / Reject (<0.20)│
└───────────────────────────────────────┘
       │ [Decupaje "Incerte": 0.20-0.28]
       ▼
┌───────────────────────────────────────┐
│ PASUL 5B: BATCH VALIDATION (CLAUDE)   │ --- (Call API - 1 Call/Batch)
│ The Clinical Polish (Arbitraj vizual) │
└───────────────────────────────────────┘
       │ [JSON: Final Labels or "REJECT"]
       ▼
[Output: Obiecte validate (PNG) + Metadata + Overlay Vizual]
```

---

## 2. Detalii Tehnice și Managementul Modelelor (Lazy Loading)

Pentru a eficientiza consumul de VRAM/RAM (critic pe Apple Silicon / MPS) și timpul de startup, modelele grele nu sunt instanțiate global. Se folosește clasa-singleton `Models` care folosește pattern-ul **Lazy Initialization**. 
Modelele sunt încărcate în VRAM doar când execuția ajunge fizic la ele:
- `AutoModelForZeroShotObjectDetection` (DINO): ~1.2GB.
- `SAM2ImagePredictor` (Hiera Large): ~2.5GB.
- `OpenCLIP` (ViT-L-14): ~1.7GB.

**Hardware Backend Routing:**
`device = "mps" if torch.backends.mps.is_available() else ("cuda" if torch.cuda.is_available() else "cpu")`
Asigură funcționarea cross-platform (Mac M-series sau Nvidia GPUs), cu un fallback de siguranță pe CPU (ineficient, dar safe).

---

## 3. Disecția Fiecărui Pas (Deep-Dive)

### 3.1 Pasul 1: Semantic Planning (The Brain)
Problema modelelor clasice de detecție (ex: YOLO, Faster R-CNN) este că extrag "orice" recunosc. Pentru afazie, avem nevoie de **intenție terapeutică**.

- **Transformarea Datelor:** Imaginea brută (`img_pil`) este convertită în format Numpy cu `cv2`. Dacă o latură depășește `1600px`, i se aplică o scalare proporțională pentru a reduce greutatea fișierului. Imaginea este encodată în `Base64` (JPEG format, 85% quality) pentru a satisface cerințele de upload ale API-ului Anthropic.
- **Model utilizat:** `claude-opus-4-7` (sau `claude-3-5-sonnet` în funcție de availability).
- **Prompt Engineering:** Se injectează variabila `persona` ("Pacient: fosta bucătăreasă, 62 ani"). Prompt-ul forțează Claude să preia rolul de *Speech-Language Pathologist* și să impună *Gold Standard Rules* (evitarea clutter-ului, selecția obiectelor de înaltă frecvență vizuală).
- **Structura I/O:** 
  Claude primește imaginea B64 + text și trebuie să răspundă **doar** cu JSON.
  ```json
  {
    "objects": [
      {
        "full_name": "Oală de supă",
        "search_term": "cooking pot on stove",
        "therapeutic_priority": "High"
      }
    ]
  }
  ```
- **Rol în Pipeline:** Variabila extrasă `search_term` devine input pentru Grounding DINO.

### 3.2 Pasul 2: Localizarea Zero-Shot (Grounding DINO)
- **Logica Tensorilor:** DINO nu primește array-uri de texte, ci un singur string imens, concatenat cu puncte: `"cooking pot on stove. kitchen knife. plate."`.
- **Procesare Pytorch:** Imaginea și textul trec prin `AutoProcessor` și sunt transferate pe `device`. 
- **Evaluare (Thresholding):** Rezultatul din model este o matrice de probabilități (Logits) pentru fiecare cuvânt. Trecem Logits prin funcția de post-procesare (`post_process_grounded_object_detection`).
- **Filtrarea:** Deoarece wrapper-ul HuggingFace (versiunea 4.40+) nu mai suportă `box_threshold` direct în post_processor, se aplică un mască booleană pe numpy arrays:
  ```python
  keep = results["scores"] > 0.25 # Se aruncă detecțiile cu încredere sub 25%
  ```
- **Output:** Un tensor bidimensional `boxes` de formă `[N, 4]` (x1, y1, x2, y2).

### 3.3 Pasul 3: Segmentarea (SAM 2)
Modelul Segment Anything 2 este utilizat în modul *Box Prompting* (oferind coordonate în loc de puncte de interes).
- **Mecanica SAM:** Se injectează setul complet de imagini în predictor (`predictor.set_image(image_rgb)`). Această etapă calculează Embedding-urile imaginii, care sunt foarte grele computațional, dar se calculează **o singură dată per imagine**.
- **Generarea Măștilor:** Pentru fiecare box `[x1, y1, x2, y2]`, se cere SAM2 să prevadă măști. `multimask_output=True` returnează 3 candidate de mască (pentru ambiguități - ex: vrei "geamul" de la cuptor sau tot cuptorul?).
- **Selecția:** Alegem masca cu cel mai mare scor (`np.argmax(scores)`). Output-ul este un array boolean 2D (`True`/`False`), de dimensiunea imaginii originale.

### 3.4 Pasul 4: Optimizarea Grafică (Feathering & Bounding Box)
Pentru a folosi obiectele în UI, decupajele "brute" ale lui SAM sunt prea dure și conțin spațiu gol inutil (dacă imaginea originală e de 4K, iar obiectul de 200px, salvarea lui într-un PNG 4K ar distruge memoria telefonului).
1. **Identificarea limitelor absolute (Strict Cropping):** Folosim `np.where(mask)` pentru a găsi pixelii de minim și maxim X,Y. Astfel decupăm un pătrat Numpy care conține fix obiectul.
2. **Feathering (Anti-Aliasing):**
   - Canalul Alpha (Masca booleană tăiată) este convertit în format PIL Image (`mode='L'`).
   - Se aplică `ImageFilter.GaussianBlur(radius=1.5)`. Marginile "pătrățoase" ale pixelilor capătă un gradient fin (de la 100% opacitate trec la 80, 50, 20% pe ultimele margini).
3. **Recompunere:** Masca "blured" este suprapusă peste pixelii RGB (`crop_pil.putalpha(mask_pil)`), rezultând un decupaj perfect integrabil grafic.

### 3.5 Pasul 5: Sistemul Ierarhic de Verificare Clinică
Aici are loc economia majoră de bani (API calls) și de timp. Validăm calitatea PNG-ului extras față de cuvântul dorit.

#### 5.1 Nivelul 1: OpenCLIP (Rapid, Local, Gratuit)
- **Embedding vizual-semantic:** PNG-ul este convertit în format RGB pur (fundal alb). Acesta și numele dorit (plus distractori: `"nothing", "shadow"`) sunt trecute prin CLIP (ViT-L-14).
- **Măsurarea Cosine Similarity:** Produsul vectorial (`img_feat @ txt_feat.T`) calculează alinierea dintre imagine și text.
- **Logica de Thresholding (Decizia automată):**
  - **Scor > 0.28:** Imaginea se potrivește perfect cu textul (auto-validată).
  - **Scor < 0.20:** Imaginea e gunoi (ex: umbra unui aragaz). (Respinsă automat).
  - **Scor [0.20 - 0.28]:** Obiectul e ambiguu. Îl punem în dicționarul `uncertain_crops`.

#### 5.2 Nivelul 2: Claude Vision Batching (Arbitraj Clinic, Call API)
Acest cod se execută **doar** dacă avem elemente în `uncertain_crops`.
- **Prevenirea Rate-Limiting:** În loc de `N` call-uri secvențiale pentru `N` obiecte incerte, le trimitem pe toate odată!
- **Optimizarea Tokenilor (Downscaling):** Fiecare crop PNG incert își pierde transparența (background alb) și este redimensionat agresiv folosind filtrul matematic `LANCZOS` la maxim `384px` pe latura lungă. Este salvat ca JPEG cu `Quality 75`. Asta reduce numărul de tokeni vizuali cu ~80%.
- **Prompting-ul Batch:** Claude primește un array de texte și poze: 
  *"Poza 1 (Nume: Oală)*
  *[poză B64]*
  *Poza 2 (Nume: Cuțit)*
  *[poză B64]*
  *Spune-mi care sunt ok și care sunt REJECT, în ordine."*
- **Sincronizarea Datelor:** Se mapează JSON-ul returnat (un simplu array de string-uri) cu dicționarul `id_mapping` pentru a stabili ce imagini incerte au devenit `valid_assets` și care au fost eliminate.

### 3.6 Pasul 6: Trasabilitate și Salvare (Output)
Obiectele finale sunt salvate pe disc într-o structură organizată, necesară integrării cu aplicațiile mobile sau web (ex: backend Node.js / Python pentru React Native / Flutter).

- **Vizualizarea de validare (Overlay-ul):** Scriptul creează o imagine "dovadă" (`GOLD_STANDARD_RESULT.png`).
  - Crează un overlay (cu o culoare numpy random).
  - Folosește ecuația matematică pentru "Alpha Blending" în OpenCV:
    `cv2.addWeighted(overlay, 0.45, final_viz, 0.55, 0, final_viz)`
  - Adaugă text (Shadowed text pentru lizibilitate folosind `cv2.putText` de două ori, prima dată cu grosime 4 și alb, a doua oară cu grosime 2 și culoare, pentru efect de glow-stroke).
- **Salvarea PNG-urilor de UI:** Crop-urile RGBA fine sunt stocate în folderul `/assets/` folosind prefixarea indexului și a numelui gold-standard validat (Ex: `2_CUP.png`).

---

## 4. Recomandări pentru "System Engineering" (Future Work)
Documentul actual definește faza "Script Stabil". Când se va trece la producție, recomandăm:
1. **Containerizarea (Docker):** Modelele DINO și SAM2 ar trebui izolate într-un microserviciu GPU (FastAPI pe un H100 AWS/GCP), în timp ce apelurile Claude și logica de rețea pot sta pe o mașină CPU normală.
2. **WebSockets/Streaming:** Latența SAM2 + Claude poate ajunge la 5-15 secunde per imagine pe un server mediu. Răspunsurile (pe măsură ce CLIP validează instant obiecte) ar trebui trimise prin WebSocket către clientul mobil (pentru ca utilizatorul să vadă că obiectele apar treptat pe ecran).
3. **Baza de Date Terapeutică:** Pasul 5B ar trebui să întoarcă și un grad de dificultate silabică și indicii fonemice (`cues`), pregătite pentru inserarea în MongoDB/PostgreSQL, așa cum a fost menționat în discuțiile tehnice anterioare.
