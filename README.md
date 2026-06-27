# 🎨 PixelForge Cloud

PixelForge Cloud is an image processing application designed around a **Cloud-Powered Microservice Architecture**. It decouples the user interface from resource-intensive machine learning algorithms, enabling fast, iterative image editing.

---

## 🏗️ Architecture & How It Works

PixelForge uses a decoupled microservices design:

1. **Frontend Client (Streamlit)**: A lightweight user interface that accepts user image uploads and renders real-time filter adjustments. It performs no processing locally. Instead, it issues HTTP requests to the backend API and polls for updates.
2. **Backend API Gateway (FastAPI)**: Handles client requests, performs cryptographic deduplication, manages pipeline workflows, and delegates resource-intensive ML tasks to a background thread pool executor.
3. **Cache Storage (Redis)**: Acts as the state coordinator. The backend caches original images, intermediate steps, and task processing states in Redis, allowing sequential filter chaining ("Keep Editing") without sending massive images back and forth between client and server.

```mermaid
graph TD
    User([User]) -->|Uploads Image / Adjusts Sliders| Streamlit[Streamlit UI - Port 8502]
    Streamlit -->|1. HTTP POST: Task Request| FastAPI[FastAPI Backend - Port 7860]
    FastAPI -->|2. Cryptographic Dedup Check| Redis[(Redis Cache)]
    FastAPI -->|3. Dispatch to Worker| WorkerPool[Thread Worker Pool]
    WorkerPool -->|4. Run ML Models & OpenCV| ML[Rembg / EasyOCR / Caffe DNN]
    ML -->|5. Store Output Image| Redis
    Streamlit -->|6. Polling status| FastAPI
    FastAPI -->|7. Return Base64 Output| Streamlit
```

---

## 🛠️ Tech Stack

- **Frontend**: Streamlit, Pillow, Requests
- **Backend API**: FastAPI, Uvicorn, Python-Multipart
- **ML & Processing**: OpenCV, PyTorch, ONNX Runtime, EasyOCR, Rembg (U2-Net), PIL ImageEnhance
- **Caching & State**: Redis, Cryptographic Hashing (`hashlib`)
- **Containerization**: Docker

---

## 🌟 Key Features

Every single enhancement tool has been fully implemented in the backend and runs seamlessly with real-time feedback:

1. **Basic Enhancement**: Adjust image Brightness, Contrast, Saturation, and Sharpness.
2. **Colorize**: Convert black-and-white images into vivid colors using Caffe deep learning model.
3. **Pixel Enhancement**: Reduce image noise and upscale resolutions dynamically.
4. **Background Removal**: Extract subjects from backgrounds cleanly using `rembg` (U2-Net).
5. **Color Effects**: Apply Sepia, Negative, Grayscale, or high-contrast Black & White filters.
6. **Edge Detection**: Extract structural contours using customizable Canny thresholding.
7. **Watermark**: Overlay custom text with opacity, font sizing, and multiple positioning options.
8. **Text OCR**: Scan and extract text from images in multiple languages using `EasyOCR`.
9. **Rotate & Resize**: Rotate by custom angles and scale by width, height, or both.
10. **Vignette Effect**: Apply natural lighting vignettes with customized colors and intensity.
11. **Frame**: Add Solid, Double-layered, or Shadow-styled frames to your borders.
12. **Filters**: Instantly apply Gaussian Blur, Contour outlines, Emboss styling, Edge Enhancing, Smoothing, and Sharpening.

---

## ⚡ Quick Start

### Prerequisites
Ensure you have **Python 3.9+** and a running **Redis server** or Redis credentials (defined in the `backend/.env` file).

### How to Run:
You can boot both the frontend and backend microservices together using a single script:

1. Open your terminal in the project directory.
2. Run the start script:
   ```bash
   ./start_dev.sh
   ```
3. Open your browser and navigate to the printed Streamlit URL (usually `http://localhost:8502`).
