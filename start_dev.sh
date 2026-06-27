#!/bin/bash
# Exit immediately if a command exits with a non-zero status
set -e 
echo "Booting PixelForge Local Development Environment..."

echo "Checking Backend Environment..."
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

echo "Starting FastAPI Gateway on Port 7860..."
# Run uvicorn in the background (&)
uvicorn main:app --host 0.0.0.0 --port 7860 &
BACKEND_PID=$!
deactivate
cd ..

echo "Checking Frontend Environment..."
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

echo "Starting Streamlit UI..."
streamlit run app.py
trap "kill $BACKEND_PID" EXIT #ctrl c exit