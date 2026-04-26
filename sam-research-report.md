# Semantic Object Extraction Pipeline (Vision & SAM)

## Executive Summary
This document details the Hybrid Semantic Object Extraction pipeline (codenamed "Aphasia App" Pipeline), finalized in the `ultimate_pipeline.py` script. 

The system solves the complex problem of semantic object segmentation and recognition. It combines the contextual reasoning of a Large Language Model (Claude Vision) with the zero-shot precision of specialized on-device vision models (Grounding DINO, SAM 2, OpenCLIP). The goal is to extract pixel-perfect, clinically validated UI assets from raw photographs.

## The Hybrid Architecture

The pipeline executes a 5-step waterfall process, ensuring that only therapeutically relevant, visually clear objects are extracted.

### Step 1: Semantic Planning (The Brain)
- **Technology:** Claude 3.5 Sonnet / Claude 3 Opus (Anthropic API).
- **Process:** Traditional models extract *everything*. For a therapeutic app, we need *intention*. The image is downscaled (max 1600px), JPEG-compressed (85% quality), and sent to Claude alongside a "Patient Persona" (e.g., "62-year-old former cook").
- **Output:** Claude acts as a Speech-Language Pathologist and returns a strict JSON array containing the `full_name`, a highly specific `search_term`, and a `therapeutic_priority` for 6-8 optimal objects.

### Step 2: Zero-Shot Localization
- **Technology:** Grounding DINO (Swin-B/Base).
- **Process:** The model takes the raw image and a concatenated string of the `search_terms` provided by Claude. It performs zero-shot object detection without needing prior specific training on those classes.
- **Output:** 2D Bounding Boxes `[x1, y1, x2, y2]` and confidence scores. Detections with confidence < 0.25 are discarded.

### Step 3: Pixel-Perfect Segmentation
- **Technology:** Segment Anything 2 (SAM 2 - Hiera Large).
- **Process:** SAM 2 calculates the image embeddings *once* (computationally heavy). Then, it uses the bounding boxes from Step 2 as prompts. For each box, it generates multiple mask candidates to resolve ambiguity, automatically selecting the highest-scoring mask.
- **Output:** Exact boolean/binary 2D masks representing the pixel boundaries of the objects.

### Step 4: Strict Cropping & Graphical Optimization
- **Process:** To make the assets usable in a UI (mobile/web) without bloating memory, the script strictly crops the image to the exact bounding limits of the mask.
- **Feathering (Anti-Aliasing):** Using OpenCV and PIL, the binary mask is converted to a grayscale alpha channel. A `GaussianBlur(radius=1.5)` is applied to the edges. This softens the jagged pixel edges, allowing the object to blend seamlessly into any UI background.
- **Output:** RGBA PNG images with transparent, feathered backgrounds.

### Step 5: Hierarchical Clinical Validation
To minimize API costs and latency, validation is split into two tiers:

1. **Tier 1: Fast-Filter (OpenCLIP ViT-L-14)**
   - **Process:** Runs locally. Calculates the Cosine Similarity between the cropped asset and its text label.
   - **Thresholds:**
     - Score > 0.28: Auto-validated (Perfect match).
     - Score < 0.20: Rejected (Likely a shadow or blurry mess).
     - Score [0.20 - 0.28]: Marked as "Uncertain".

2. **Tier 2: Batch Validation (Claude Vision)**
   - **Process:** Only triggers for "Uncertain" crops. To prevent rate limits and save tokens, all uncertain crops are downscaled to 384px (Lanczos filter), pasted on a white background, and sent in a *single* batch API request to Claude.
   - **Output:** Claude arbitrates the final decision, returning the finalized name or a "REJECT" flag.

## Hardware & System Engineering Concepts

### 1. Lazy Loading (VRAM Management)
The script implements a `Models` singleton class using the Lazy Initialization pattern. Models (DINO ~1.2GB, SAM 2 ~2.5GB, CLIP ~1.7GB) are only loaded into VRAM precisely when their respective function is called. This prevents Out-Of-Memory (OOM) crashes on constrained edge devices like Apple Silicon (Mac M1/M2).

### 2. Device Routing
The pipeline dynamically routes tensor operations:
`device = "mps" if torch.backends.mps.is_available() else ("cuda" if torch.cuda.is_available() else "cpu")`

## Recommendations for the Architect Agent

When building the end-to-end system:
1. **Microservice Architecture:** Isolate Grounding DINO and SAM 2 in a GPU-accelerated microservice (e.g., FastAPI on AWS/GCP with Nvidia hardware) for production. Local MPS is great for development, but SAM 2 is too heavy for concurrent mobile backend requests on CPU.
2. **WebSocket Streaming:** Because the pipeline involves multiple heavy steps and API calls, the overall latency can be 5-15 seconds. Use WebSockets to stream validated assets back to the client UI one by one as they pass the CLIP filter, rather than making the user wait for the entire batch.
3. **Database Integration:** The final validated objects, along with Claude's therapeutic metadata (priority, syllable difficulty), should be stored in a NoSQL database (MongoDB) or PostgreSQL, with the PNG assets uploaded to an S3 bucket or CDN.