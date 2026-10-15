import psycopg

DATABASE_URL = (
    "host=localhost "
    "dbname=pdfbot "
    "user=pdfbot_user "
    "password=pdfbot_password"
)

connection = psycopg.connect(DATABASE_URL)

print("Database connected successfully!")

connection.close()