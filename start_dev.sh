#!/bin/bash

# Exit immediately if a command exits with a non-zero status
set -e 

echo "🔥 Booting PixelForge Local Development Environment..."

# # 1. Fetch Models if missing
# python3 download_models.py

# 2. Setup Backend Environment
echo "⚙️  Checking Backend Environment..."
cd backend
if [ ! -d "venv_back" ]; then
    echo "Creating backend venv..."
    python3 -m venv venv_back
    source venv_back/bin/activate
    pip install --upgrade pip
    pip install -r requirements.txt
else
    source venv_back/bin/activate
fi

# Load Redis credentials into terminal session
if [ -f .env ]; then
    export $(cat .env | xargs)
fi

echo "🚀 Starting FastAPI Gateway on Port 7860..."
# Run uvicorn in the background (&)
uvicorn main:app --host 0.0.0.0 --port 7860 &
BACKEND_PID=$!
deactivate
cd ..

# 3. Setup Frontend Environment
echo "🎨 Checking Frontend Environment..."
cd frontend
if [ ! -d "venv_front" ]; then
    echo "Creating frontend venv..."
    python3 -m venv venv_front
    source venv_front/bin/activate
    pip install --upgrade pip
    pip install -r requirements.txt
else
    source venv_front/bin/activate
fi

echo "🚀 Starting Streamlit UI..."
# When testing locally, make sure API_URL in app.py points to http://localhost:7860
streamlit run app.py

# 4. Cleanup on Exit
# When you press Ctrl+C to stop Streamlit, this traps the signal and kills FastAPI too.
trap "kill $BACKEND_PID" EXIT