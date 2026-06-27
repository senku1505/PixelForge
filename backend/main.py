from fastapi import FastAPI, UploadFile, Form, HTTPException
from fastapi.responses import JSONResponse
from contextlib import asynccontextmanager
import asyncio
from concurrent.futures import ThreadPoolExecutor
import hashlib
import io
import cv2
import numpy as np
import base64
import torch
from config import get_redis_client
import easyocr
from rembg import new_session, remove
from PIL import Image, ImageEnhance, ImageDraw, ImageFont

# Thread limits to prevent deadlocks and CPU thrashing in nested thread environments
torch.set_num_threads(1)
cv2.setNumThreads(0)

models = {}
executor = ThreadPoolExecutor(max_workers=2)
redis_client = get_redis_client()

@asynccontextmanager
async def lifespan(app: FastAPI):
    """Warm-up and cache ML models in memory at application startup."""
    print("🚀 Booting Models into Memory...")
    models['rembg_session'] = new_session("u2net")
    models['ocr'] = easyocr.Reader(['en'], gpu=False)
    
    print("Loading Colorization Weights...")
    net = cv2.dnn.readNetFromCaffe(
        'models/colorization_deploy_v2.prototxt', 
        'models/colorization_release_v2.caffemodel'
    )
    pts = np.load('models/pts_in_hull.npy')
    class8 = net.getLayerId("class8_ab")
    conv8 = net.getLayerId("conv8_313_rh")
    pts = pts.transpose().reshape(2, 313, 1, 1)
    net.getLayer(class8).blobs = [pts.astype("float32")]
    net.getLayer(conv8).blobs = [np.full([1, 313], 2.606, dtype="float32")]
    
    models['color_net'] = net
    models['color_pts'] = pts

    print("✅ All Models Loaded.")
    yield
    models.clear()

app = FastAPI(lifespan=lifespan)

def process_image_sync(image_bytes: bytes, feature: str, params: dict) -> bytes:
    """Synchronous, CPU-bound ML processing isolated from the web thread."""
    nparr = np.frombuffer(image_bytes, np.uint8)
    img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)

    if feature == "Background Removal":
        # Process rembg background removal using PIL conversion and export as PNG bytes
        img_rgb = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)
        pil_image = Image.fromarray(img_rgb)
        result_pil = remove(pil_image, session=models['rembg_session'])
        buf = io.BytesIO()
        result_pil.save(buf, format="PNG")
        return buf.getvalue()
        
    elif feature == "Text OCR":
        result = models['ocr'].readtext(img)
        text = " ".join([t[1] for t in result])
        return text.encode('utf-8')
        
    elif feature == "Edge Detection":
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        edges = cv2.Canny(gray, int(params.get('t1', 100)), int(params.get('t2', 200)))
        _, buffer = cv2.imencode('.jpg', edges)
        return buffer.tobytes()

    elif feature == "Colorize":
        # Colorize grayscale images using Caffe net and LAB color space transformation
        if len(img.shape) == 3:
            gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        else:
            gray = img
        img_color = cv2.cvtColor(gray, cv2.COLOR_GRAY2BGR)

        scaled = img_color.astype("float32") / 255.0
        lab = cv2.cvtColor(scaled, cv2.COLOR_BGR2LAB)
        
        resized = cv2.resize(lab, (224, 224))
        L = cv2.split(resized)[0]
        L -= 50

        net = models['color_net']
        net.setInput(cv2.dnn.blobFromImage(L))
        ab = net.forward()[0, :, :, :].transpose((1, 2, 0))

        ab = cv2.resize(ab, (img.shape[1], img.shape[0]))
        L_orig = cv2.split(lab)[0]
        colorized = np.concatenate((L_orig[:, :, np.newaxis], ab), axis=2)
        
        colorized = cv2.cvtColor(colorized, cv2.COLOR_LAB2BGR)
        colorized = np.clip(colorized, 0, 1)
        colorized = (255 * colorized).astype("uint8")

        _, buffer = cv2.imencode('.jpg', colorized)
        return buffer.tobytes()

    elif feature == "Basic Enhancement":
        pil_img = Image.fromarray(cv2.cvtColor(img, cv2.COLOR_BGR2RGB))
        if 'brightness' in params:
            pil_img = ImageEnhance.Brightness(pil_img).enhance(float(params['brightness']))
        if 'contrast' in params:
            pil_img = ImageEnhance.Contrast(pil_img).enhance(float(params['contrast']))
        if 'saturation' in params:
            pil_img = ImageEnhance.Color(pil_img).enhance(float(params['saturation']))
        if 'sharpness' in params:
            pil_img = ImageEnhance.Sharpness(pil_img).enhance(float(params['sharpness']))
        out_img = cv2.cvtColor(np.array(pil_img), cv2.COLOR_RGB2BGR)
        _, buffer = cv2.imencode('.jpg', out_img)
        return buffer.tobytes()

    elif feature == "Pixel Enhancement":
        denoise_strength = float(params.get('denoise_strength', 10))
        upscale_factor = float(params.get('upscale_factor', 2))
        if denoise_strength > 0:
            img = cv2.fastNlMeansDenoisingColored(img, None, denoise_strength, denoise_strength, 7, 21)
        if upscale_factor != 1.0:
            w, h = int(img.shape[1] * upscale_factor), int(img.shape[0] * upscale_factor)
            img = cv2.resize(img, (w, h), interpolation=cv2.INTER_CUBIC)
        _, buffer = cv2.imencode('.jpg', img)
        return buffer.tobytes()

    elif feature == "Color Effects":
        eff = params.get('effect', 'Grayscale')
        if eff == "Grayscale":
            img = cv2.cvtColor(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY), cv2.COLOR_GRAY2BGR)
        elif eff == "Negative":
            img = cv2.bitwise_not(img)
        elif eff == "Black & White":
            gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
            _, thresh = cv2.threshold(gray, 127, 255, cv2.THRESH_BINARY)
            img = cv2.cvtColor(thresh, cv2.COLOR_GRAY2BGR)
        elif eff == "Sepia":
            kernel = np.array([[0.272, 0.534, 0.131],
                               [0.349, 0.686, 0.168],
                               [0.393, 0.769, 0.189]])
            img = cv2.transform(img, kernel)
            img = np.clip(img, 0, 255).astype(np.uint8)
        _, buffer = cv2.imencode('.jpg', img)
        return buffer.tobytes()

    elif feature == "Watermark":
        pil_img = Image.fromarray(cv2.cvtColor(img, cv2.COLOR_BGR2RGB)).convert("RGBA")
        txt = Image.new("RGBA", pil_img.size, (255, 255, 255, 0))
        draw = ImageDraw.Draw(txt)
        text = params.get('text', '© 2026')
        opacity = int(float(params.get('opacity', 0.5)) * 255)
        pos_name = params.get('position', 'bottom-right')
        font_size = int(params.get('font_size', 40))
        
        try:
            font = ImageFont.truetype("Arial.ttf", font_size)
        except:
            try:
                font = ImageFont.truetype("DejaVuSans.ttf", font_size)
            except:
                font = ImageFont.load_default()
        
        if hasattr(draw, "textbbox"):
            bbox = draw.textbbox((0, 0), text, font=font)
            tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
        else:
            tw, th = draw.textsize(text, font=font)
            
        w, h = pil_img.size
        if pos_name == "bottom-right":
            x, y = w - tw - 20, h - th - 20
        elif pos_name == "bottom-left":
            x, y = 20, h - th - 20
        elif pos_name == "top-right":
            x, y = w - tw - 20, 20
        elif pos_name == "top-left":
            x, y = 20, 20
        else:
            x, y = (w - tw) // 2, (h - th) // 2
            
        draw.text((x, y), text, fill=(255, 255, 255, opacity), font=font)
        combined = Image.alpha_composite(pil_img, txt).convert("RGB")
        img = cv2.cvtColor(np.array(combined), cv2.COLOR_RGB2BGR)
        _, buffer = cv2.imencode('.jpg', img)
        return buffer.tobytes()

    elif feature == "Rotate & Resize":
        angle = float(params.get('angle', 0))
        if angle != 0:
            h_orig, w_orig = img.shape[:2]
            center = (w_orig // 2, h_orig // 2)
            rot_matrix = cv2.getRotationMatrix2D(center, angle, 1.0)
            img = cv2.warpAffine(img, rot_matrix, (w_orig, h_orig))
        
        resize_opt = params.get('resize_option', 'Width')
        h_orig, w_orig = img.shape[:2]
        if resize_opt == "Width" and 'width' in params:
            new_w = int(params['width'])
            new_h = int(h_orig * (new_w / w_orig))
            img = cv2.resize(img, (new_w, new_h))
        elif resize_opt == "Height" and 'height' in params:
            new_h = int(params['height'])
            new_w = int(w_orig * (new_h / h_orig))
            img = cv2.resize(img, (new_w, new_h))
        elif resize_opt == "Both" and 'width' in params and 'height' in params:
            new_w = int(params['width'])
            new_h = int(params['height'])
            img = cv2.resize(img, (new_w, new_h))
            
        _, buffer = cv2.imencode('.jpg', img)
        return buffer.tobytes()

    elif feature == "Vignette Effect":
        intensity = float(params.get('vignette_intensity', 0.5))
        color_hex = params.get('vignette_color', '#000000').lstrip('#')
        vc = tuple(int(color_hex[i:i+2], 16) for i in (4, 2, 0))
        
        h_orig, w_orig = img.shape[:2]
        kernel_x = cv2.getGaussianKernel(w_orig, w_orig/2)
        kernel_y = cv2.getGaussianKernel(h_orig, h_orig/2)
        kernel = kernel_y * kernel_x.T
        mask = kernel / kernel.max()
        mask = 1 - intensity * (1 - mask)
        
        v_img = np.zeros_like(img)
        for i in range(3):
            v_img[:,:,i] = vc[i]
            
        mask_3d = np.expand_dims(mask, axis=2)
        img = (img * mask_3d + v_img * (1 - mask_3d)).astype(np.uint8)
        
        _, buffer = cv2.imencode('.jpg', img)
        return buffer.tobytes()

    elif feature == "Frame":
        fw = int(params.get('frame_width', 10))
        color_hex = params.get('frame_color', '#FFFFFF').lstrip('#')
        fc = tuple(int(color_hex[i:i+2], 16) for i in (4, 2, 0))
        style = params.get('frame_style', 'Solid')
        
        if style == "Solid":
            img = cv2.copyMakeBorder(img, fw, fw, fw, fw, cv2.BORDER_CONSTANT, value=fc)
        elif style == "Double":
            gap = max(2, fw // 3)
            img = cv2.copyMakeBorder(img, gap, gap, gap, gap, cv2.BORDER_CONSTANT, value=fc)
            img = cv2.copyMakeBorder(img, gap, gap, gap, gap, cv2.BORDER_CONSTANT, value=(0,0,0))
            img = cv2.copyMakeBorder(img, fw - 2*gap, fw - 2*gap, fw - 2*gap, fw - 2*gap, cv2.BORDER_CONSTANT, value=fc)
        elif style == "Shadow":
            img = cv2.copyMakeBorder(img, fw, fw, fw, fw, cv2.BORDER_CONSTANT, value=fc)
            img = cv2.copyMakeBorder(img, 0, fw, 0, fw, cv2.BORDER_CONSTANT, value=(50, 50, 50))
            
        _, buffer = cv2.imencode('.jpg', img)
        return buffer.tobytes()

    elif feature == "Filters":
        ft = params.get('filter_type', 'Blur')
        if ft == "Blur":
            strength = int(params.get('blur_strength', 2)) * 2 + 1
            img = cv2.GaussianBlur(img, (strength, strength), 0)
        elif ft == "Contour":
            kernel = np.array([[-1,-1,-1], [-1,8,-1], [-1,-1,-1]])
            img = cv2.filter2D(img, -1, kernel)
        elif ft == "Emboss":
            kernel = np.array([[-2,-1,0], [-1,1,1], [0,1,2]])
            img = cv2.filter2D(img, -1, kernel)
        elif ft == "Edge Enhance":
            kernel = np.array([[0, 0, 0], [-1, 1, 0], [0, 0, 0]])
            img = cv2.addWeighted(img, 1.5, cv2.filter2D(img, -1, kernel), -0.5, 0)
        elif ft == "Smooth":
            img = cv2.bilateralFilter(img, 9, 75, 75)
        elif ft == "Sharpen":
            kernel = np.array([[0,-1,0], [-1,5,-1], [0,-1,0]])
            img = cv2.filter2D(img, -1, kernel)
            
        _, buffer = cv2.imencode('.jpg', img)
        return buffer.tobytes()
        
    # (Add your other processing functions here following the same byte-in, byte-out pattern)
    
    # Default return if no feature matched
    _, buffer = cv2.imencode('.jpg', img)
    return buffer.tobytes()

@app.post("/api/process/")
async def process_endpoint(
    file: UploadFile = None, 
    source_task_id: str = Form(None), 
    feature: str = Form(...),
    params: str = Form("{}")
):
    # Resolve input bytes (upload or chained cache) and generate unique task hash
    if file:
        image_bytes = await file.read()
    elif source_task_id:
        image_bytes = redis_client.get(source_task_id)
        if not image_bytes:
            raise HTTPException(status_code=404, detail="Previous image expired from cache.")
    else:
        raise HTTPException(status_code=400, detail="Must provide file or source_task_id")

    state_string = f"{hashlib.sha256(image_bytes).hexdigest()}_{feature}_{params}"
    task_id = hashlib.sha256(state_string.encode()).hexdigest()

    cached_status = redis_client.get(f"status_{task_id}")
    if cached_status:
        cached_status_str = cached_status.decode('utf-8') if isinstance(cached_status, bytes) else cached_status
        if not cached_status_str.startswith("FAILED"):
            return {"task_id": task_id, "status": "CACHED"}

    # Initialize task status in Redis and run the processing in a background worker pool
    redis_client.set(f"status_{task_id}", "PROCESSING", ex=300)
    loop = asyncio.get_running_loop()
    
    def background_task():
        try:
            import json
            parsed_params = json.loads(params)
            result_bytes = process_image_sync(image_bytes, feature, parsed_params)
            redis_client.set(task_id, result_bytes, ex=300)
            redis_client.set(f"status_{task_id}", "SUCCESS", ex=300)
        except Exception as e:
            redis_client.set(f"status_{task_id}", f"FAILED: {str(e)}", ex=300)

    loop.run_in_executor(executor, background_task)
    return {"task_id": task_id, "status": "PENDING"}

@app.get("/api/status/{task_id}")
async def check_status(task_id: str):
    status = redis_client.get(f"status_{task_id}")
    if not status:
        return JSONResponse({"status": "NOT_FOUND"}, status_code=404)
        
    status = status.decode('utf-8') if isinstance(status, bytes) else status
    
    if status == "SUCCESS":
        result_bytes = redis_client.get(task_id)
        b64_string = base64.b64encode(result_bytes).decode('utf-8')
        return {"status": "SUCCESS", "data": b64_string}
        
    return {"status": status}