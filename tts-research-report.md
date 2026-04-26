# Voice Cloning & TTS Research Report

## Executive Summary
This document outlines the research, evaluation, and final implementation strategy for local Voice Cloning and Text-to-Speech (TTS) capabilities. The research was conducted to determine the most viable local models for generating high-quality cloned voices from short reference audios (7s, 14s, 30s) across both English and Romanian languages.

The final implementation is orchestrated in the `voice_clone_compare.py` script, which acts as an automated benchmarking and execution pipeline.

## Evaluated Models & Technologies

The research focused on three state-of-the-art open-source TTS models:

### 1. XTTS v2 (by Coqui)
- **Technology:** Autoregressive transformer-based TTS.
- **Strengths:** Excellent multilingual support (including Romanian and English), requires very short reference audio (as little as 3 seconds), and produces highly expressive and natural-sounding speech.
- **Hardware:** Capable of running on Apple Silicon (MPS), though fallback to CPU is implemented for stability during edge cases.

### 2. OpenVoice v2 (by MyShell)
- **Technology:** Uses a base speaker TTS coupled with a Tone Color Converter to decouple voice styling from language/accent generation.
- **Strengths:** Extreme speed and flexibility. It first generates a base voice, then extracts the "tone color" (timbre) from the reference audio and applies it to the base generation.
- **Hardware:** Predominantly runs on CPU for Mac environments due to current compatibility constraints, but remains highly performant.

### 3. Fish Speech 1.5
- **Technology:** Built on top of VQ-GAN and LLM-based architectures (similar to Llama but for audio tokens). It uses a semantic token approach.
- **Strengths:** High fidelity and very realistic intonation.
- **Hardware:** Experimental on Mac M1/MPS, requiring significant memory (~3GB model) and specific `vqgan` inference steps.

## Pipeline Architecture: `voice_clone_compare.py`

The final script is a robust testing and generation harness. If you are integrating this into a larger end-to-end application, the pipeline logic should be replicated or wrapped in a microservice.

### 1. Setup & Preprocessing
- **Reference Ingestion:** Accepts multiple audio formats (`.wav`, `.mp3`, `.m4a`, etc.).
- **Normalization:** Uses `ffmpeg` to standardize all references to **16kHz, mono**. This is a strict requirement for models like XTTS.
- **Length Variation:** Automatically slices reference audios into 7s, 14s, and 30s variants to test the impact of reference length on cloning fidelity.

### 2. Execution Engine
- The script dynamically routes execution based on the chosen model.
- It iterates through a matrix of: `Models` × `Voices` × `Reference Lengths` × `Test Sentences`.
- Tracks generation time per replica to evaluate production readiness (latency).

### 3. Output & Reporting
- Generates a comprehensive JSON report containing timing metrics and success rates.
- Provides an interactive CLI playback tool to conduct side-by-side auditory comparisons (A/B testing) of the generated artifacts against the original reference.

## Recommendations for the Architect Agent

When building the end-to-end application, keep these architectural constraints in mind:

1. **Hardware Routing:** Apple Silicon (MPS) support in PyTorch for audio models is still volatile. Always implement a `try-except` block to fallback to `cpu` if the `mps` device crashes during tensor operations.
2. **Model Selection:** 
   - Use **XTTS v2** if multilingual support (specifically Romanian) and high expressiveness are top priorities.
   - Use **OpenVoice v2** if you need an architecture that decouples language generation from voice timbre.
3. **Containerization & Deployment:** These models require heavy dependencies (`torch`, `TTS`, `ffmpeg`). It is highly recommended to isolate the TTS generation into a dedicated Python microservice (e.g., FastAPI) rather than bundling it directly with the core application logic.
4. **Asynchronous Processing:** TTS generation takes seconds per sentence. The API should be asynchronous (WebSockets or Polling) to prevent blocking the UI thread on the client side.