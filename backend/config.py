import os
from dotenv import load_dotenv
import redis

# This loads the URL from your .env file into the system's environment
load_dotenv()

# This grabs the value specifically for 'UPSTASH_REDIS_REST_URL'
REDIS_URL = os.getenv("UPSTASH_REDIS_REST_URL")

def get_redis_client():
    # This uses the URL we just loaded
    return redis.Redis.from_url(REDIS_URL, decode_responses=False)