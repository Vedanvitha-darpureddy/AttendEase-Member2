
import os
import mysql.connector
from dotenv import load_dotenv

load_dotenv()

def get_db_connection():
    try:
        config = {
            "host": os.getenv("DB_HOST", "localhost"),
            "user": os.getenv("DB_USER", "root"),
            "password": os.getenv("DB_PASSWORD", "Veda@2006"),
            "database": os.getenv("DB_NAME", "attendease_db"),
            "port": int(os.getenv("DB_PORT", "3306"))
        }

        # Enable TLS certificate verification for TiDB Cloud
        ssl_ca = os.getenv("DB_SSL_CA")

        if ssl_ca:
            config["ssl_ca"] = ssl_ca
            config["ssl_verify_cert"] = True
            config["ssl_verify_identity"] = True

        connection = mysql.connector.connect(**config)
        return connection

    except mysql.connector.Error as error:
        print("Database connection error:", error)
        return None
