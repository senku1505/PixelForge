import streamlit as st
from PIL import Image
import io
import requests
import time
import base64
import json

# ==========================================
# CONFIGURATION & STATE
# ==========================================
# API_URL = "https://your-backend-space-url.hf.space" # REPLACE THIS WITH YOUR FASTAPI SPACE URL
API_URL = "http://localhost:7860"

st.set_page_config(
    layout="wide",
    page_title="PixelForge",
    initial_sidebar_state="expanded"
)

# Custom CSS for better UI (carried over from your original)
st.markdown("""
    <style>
    @import url('https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;600;800&display=swap');
    
    html, body, [class*="css"]  {
        font-family: 'Outfit', sans-serif;
    }
    
    .stApp {
        background: linear-gradient(135deg, #0f172a 0%, #1e1b4b 100%);
        color: #f8fafc;
    }
    
    .title-container {
        text-align: center;
        margin-bottom: 2rem;
    }
    
    .stButton>button {
        width: 100%;
        background: linear-gradient(90deg, #6366f1 0%, #4f46e5 100%);
        color: white;
        border: none;
        border-radius: 8px;
        padding: 0.6rem 1.2rem;
        font-weight: 600;
        transition: all 0.3s ease;
        box-shadow: 0 4px 6px -1px rgba(99, 102, 241, 0.2);
    }
    .stButton>button:hover {
        transform: translateY(-2px);
        box-shadow: 0 10px 15px -3px rgba(99, 102, 241, 0.4);
        background: linear-gradient(90deg, #4f46e5 0%, #4338ca 100%);
    }
    
    .stDownloadButton>button {
        width: 100%;
        background: linear-gradient(90deg, #10b981 0%, #059669 100%);
        color: white;
        border: none;
        border-radius: 8px;
        font-weight: 600;
        transition: all 0.3s ease;
        box-shadow: 0 4px 6px -1px rgba(16, 185, 129, 0.2);
    }
    .stDownloadButton>button:hover {
        transform: translateY(-2px);
        box-shadow: 0 10px 15px -3px rgba(16, 185, 129, 0.4);
        background: linear-gradient(90deg, #059669 0%, #047857 100%);
    }
    
    div[data-testid="column"] {
        background: rgba(30, 41, 59, 0.4);
        padding: 1.5rem;
        border-radius: 12px;
        border: 1px solid rgba(255, 255, 255, 0.05);
        backdrop-filter: blur(12px);
        box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1);
        margin-bottom: 1rem;
    }
    </style>
    """, unsafe_allow_html=True)

# Initialize Session State for Iterative Processing
if 'current_task_id' not in st.session_state:
    st.session_state.current_task_id = None
if 'committed_task_id' not in st.session_state:
    st.session_state.committed_task_id = None
if 'processed_image' not in st.session_state:
    st.session_state.processed_image = None
if 'last_processed_settings' not in st.session_state:
    st.session_state.last_processed_settings = None
if 'extracted_text' not in st.session_state:
    st.session_state.extracted_text = None
if 'base_image' not in st.session_state:
    st.session_state.base_image = None

def downscale_for_preview(image, max_width=1080):
    """Crucial optimization: Don't send massive images over HTTP for real-time edits"""
    if image.size[0] > max_width:
        ratio = max_width / image.size[0]
        new_size = (max_width, int(image.size[1] * ratio))
        return image.resize(new_size, Image.Resampling.LANCZOS)
    return image

# ==========================================
# UI LAYOUT
# ==========================================
st.markdown('<div class="title-container">', unsafe_allow_html=True)
st.title("🎨 PixelForge")
st.write("PixelForge is a comprehensive image processing and enhancement toolkit. It provides advanced tools for noise reduction, colorization, background removal, watermark overlay, and more, all processed asynchronously via FastAPI cloud microservices.")
st.markdown('</div>', unsafe_allow_html=True)

with st.sidebar:
    st.header("📁 Upload Image")
    uploaded_file = st.file_uploader("Choose an image", type=["jpg", "jpeg", "png", "webp", "gif"])
    
    # Reset iterative state if a BRAND NEW file is uploaded
    file_key = f"{uploaded_file.name}_{uploaded_file.size}" if uploaded_file else None
    if 'current_file_key' not in st.session_state:
        st.session_state.current_file_key = None
    if file_key != st.session_state.current_file_key:
        st.session_state.current_file_key = file_key
        st.session_state.current_task_id = None
        st.session_state.committed_task_id = None
        st.session_state.processed_image = None
        st.session_state.last_processed_settings = None
        st.session_state.extracted_text = None
        st.session_state.base_image = None
        
    if uploaded_file:
        st.markdown("---")
        
        # Download Section (Reads from session state later)
        st.header("💾 Export Options")
        download_format = st.selectbox("Download Format", ["PNG", "JPEG", "WebP"])
        if download_format == "JPEG":
            quality = st.slider("JPEG Quality", 1, 100, 85)
            
        if st.session_state.processed_image:
            buf = io.BytesIO()
            if download_format == "JPEG":
                img_to_save = st.session_state.processed_image
                if img_to_save.mode in ("RGBA", "LA", "P"):
                    img_to_save = img_to_save.convert("RGB")
                img_to_save.save(buf, format=download_format, quality=quality)
            else:
                st.session_state.processed_image.save(buf, format=download_format)
            
            st.download_button(
                label=f"📥 Download as {download_format}",
                data=buf.getvalue(),
                file_name=f"pixelforge_processed.{download_format.lower()}",
                mime=f"image/{download_format.lower()}",
                use_container_width=True
            )
            
        st.markdown("---")
        
    st.header("🛠️ Tools")
    feature = st.selectbox("Choose Tool:", [
        "Basic Enhancement", "Colorize", "Pixel Enhancement", "Background Removal", 
        "Color Effects", "Edge Detection", "Watermark", "Text OCR", 
        "Rotate & Resize", "Vignette Effect", "Frame", "Filters"
    ])
    
    # Pack parameters dynamically into a dictionary to send to FastAPI
    params = {}
    
    if feature == "Basic Enhancement":
        st.subheader("Enhancement Controls")
        params["brightness"] = st.slider("Brightness", 0.0, 2.0, 1.0, 0.1)
        params["contrast"] = st.slider("Contrast", 0.0, 2.0, 1.0, 0.1)
        params["saturation"] = st.slider("Saturation", 0.0, 2.0, 1.0, 0.1)
        params["sharpness"] = st.slider("Sharpness", 0.0, 2.0, 1.0, 0.1)
        
    elif feature == "Colorize":
        st.subheader("Colorization Settings")
        st.info("This will add colors to black & white images.")
        
    elif feature == "Pixel Enhancement":
        st.subheader("Pixel Enhancement Settings")
        params["denoise_strength"] = st.slider("Denoise Strength", 1, 20, 10)
        params["upscale_factor"] = st.slider("Upscale Factor", 1, 4, 2)
        
    elif feature == "Color Effects":
        st.subheader("Color Effect Options")
        params["effect"] = st.selectbox("Select Effect", ["Grayscale", "Sepia", "Negative", "Black & White"])
            
    elif feature == "Edge Detection":
        st.subheader("Edge Detection Parameters")
        params["t1"] = st.slider("Threshold 1", 0, 255, 100)
        params["t2"] = st.slider("Threshold 2", 0, 255, 200)
        
    elif feature == "Background Removal":
        st.subheader("Background Options")
        bg_option = st.radio("Background Type", ["Transparent", "Solid Color"])
        params["bg_option"] = bg_option
        if bg_option == "Solid Color":
            params["bg_color"] = st.color_picker("Choose Background Color", "#FFFFFF")
            
    elif feature == "Watermark":
        st.subheader("Watermark Settings")
        params["text"] = st.text_input("Watermark Text", "© 2026")
        params["opacity"] = st.slider("Opacity", 0.1, 1.0, 0.5)
        params["position"] = st.selectbox("Position", ["bottom-right", "bottom-left", "top-right", "top-left", "center"])
        params["font_size"] = st.number_input("Font Size", 10, 300, 100)
        
    elif feature == "Text OCR":
        st.subheader("OCR Settings")
        params["language"] = st.multiselect("Select Languages", ["en", "fr", "es", "de"], default=["en"])
        
    elif feature == "Rotate & Resize":
        st.subheader("Transform Settings")
        params["angle"] = st.slider("Rotation Angle", -180, 180, 0)
        resize_option = st.radio("Resize By", ["Width", "Height", "Both"])
        params["resize_option"] = resize_option
        if resize_option in ["Width", "Both"]:
            params["width"] = st.number_input("Width", min_value=1, max_value=4000, value=800)
        if resize_option in ["Height", "Both"]:
            params["height"] = st.number_input("Height", min_value=1, max_value=4000, value=800)
            
    elif feature == "Filters":
        st.subheader("Filter Options")
        filter_type = st.selectbox("Select Filter", ["Blur", "Contour", "Emboss", "Edge Enhance", "Smooth", "Sharpen"])
        params["filter_type"] = filter_type
        if filter_type == "Blur":
            params["blur_strength"] = st.slider("Blur Strength", 1, 5, 2)
            
    elif feature == "Frame":
        st.subheader("Frame Settings")
        params["frame_width"] = st.slider("Frame Width", 1, 50, 10)
        params["frame_color"] = st.color_picker("Frame Color", "#FFFFFF")
        params["frame_style"] = st.selectbox("Frame Style", ["Solid", "Double", "Shadow"])
        
    elif feature == "Vignette Effect":
        st.subheader("Vignette Settings")
        params["vignette_intensity"] = st.slider("Intensity", 0.0, 1.0, 0.5)
        params["vignette_color"] = st.color_picker("Vignette Color", "#000000")


# ==========================================
# MAIN EXECUTION AREA
# ==========================================
if uploaded_file:
    col_img1, col_img2 = st.columns(2)
    orig_img = Image.open(uploaded_file).convert("RGB")
    if st.session_state.base_image is None:
        st.session_state.base_image = orig_img
    
    with col_img1:
        st.subheader("Original Image" if not st.session_state.committed_task_id else "Base Image")
        st.image(st.session_state.base_image, use_column_width=True)
        st.info(f"Size: {st.session_state.base_image.size[0]}x{st.session_state.base_image.size[1]}px")
        
    with col_img2:
        st.subheader("Processed Image")
        
        current_settings = {
            "file_key": st.session_state.current_file_key,
            "feature": feature,
            "params": params,
            "committed_task_id": st.session_state.committed_task_id
        }
        
        should_run = (st.session_state.last_processed_settings != current_settings)
        
        # Dispatch the image task to FastAPI and poll the task status until complete
        if should_run:
            with st.spinner("Processing in Cloud Microservice..."):
                payload = {"feature": feature, "params": json.dumps(params)}
                files = None
                
                if st.session_state.committed_task_id:
                    payload["source_task_id"] = st.session_state.committed_task_id
                else:
                    optimized_img = downscale_for_preview(orig_img)
                    buf = io.BytesIO()
                    optimized_img.save(buf, format="JPEG", quality=85)
                    files = {"file": ("image.jpg", buf.getvalue(), "image/jpeg")}
                
                try:
                    res = requests.post(f"{API_URL}/api/process/", data=payload, files=files)
                    if res.status_code != 200:
                        st.error(f"API Error: {res.text}")
                    else:
                        task_id = res.json().get("task_id")
                        
                        while True:
                            status_res = requests.get(f"{API_URL}/api/status/{task_id}").json()
                            status = status_res.get("status")
                            
                            if status == "SUCCESS":
                                if feature == "Text OCR":
                                    st.session_state.extracted_text = base64.b64decode(status_res["data"]).decode('utf-8')
                                    st.session_state.processed_image = None
                                    st.session_state.current_task_id = task_id
                                else:
                                    img_bytes = base64.b64decode(status_res["data"])
                                    st.session_state.processed_image = Image.open(io.BytesIO(img_bytes))
                                    st.session_state.current_task_id = task_id
                                    st.session_state.extracted_text = None
                                
                                st.session_state.last_processed_settings = current_settings
                                st.rerun()
                                break
                            elif status.startswith("FAILED"):
                                st.error(status)
                                break
                                
                            time.sleep(0.5)
                            
                except Exception as e:
                    st.error(f"Connection Failed: Ensure your FastAPI Space is running. Error: {e}")
                    
        # Render the final processing results and support filter chaining
        if feature == "Text OCR" and st.session_state.extracted_text:
            st.text_area("Extracted Text", st.session_state.extracted_text, height=200)
            
        elif st.session_state.processed_image:
            st.image(st.session_state.processed_image, use_column_width=True)
            st.info(f"Processed Size: {st.session_state.processed_image.size[0]}x{st.session_state.processed_image.size[1]}px")
            
            if st.button("Keep Editing (Apply Next Filter)"):
                st.session_state.committed_task_id = st.session_state.current_task_id
                st.session_state.base_image = st.session_state.processed_image
                st.success("State saved! Select a new filter on the left.")
                st.rerun()
            


else:
    # INFO SCREEN AT START
    st.info("👈 Start by uploading an image from the sidebar")
    st.header("🌟 Features")
    col1, col2 = st.columns(2)
    with col1:
        st.markdown("""
        - ✨ Basic Image Enhancement
        - 🎨 Color Effects
        - 🖼️ Background Removal
        - ✏️ Watermark Addition
        - 📝 Text Extraction (OCR)
        - 🎨 Colorize Image
        """)
    with col2:
        st.markdown("""
        - 🔄 Rotate & Resize
        - 🌈 Filters
        - 🎯 Edge Detection
        - 🖌️ Vignette Effect
        - 🔲 Frame Addition
        - 📈 Pixel Enhancement
        """)