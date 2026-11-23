import pymupdf

PDF_PATH = (
    "backend/uploads/"
    "Knowledge_Graph_Service_Documentation 2.pdf"
)

with pymupdf.open(PDF_PATH) as document:
    print(f"Total pages: {len(document)}")

    for page_number, page in enumerate(document, start=1):
        text = page.get_text()
        images = page.get_images(full=True)
        drawings = page.get_drawings()

        print(f"\n--- Page {page_number} ---")
        print(f"Selectable text characters: {len(text)}")
        print(f"Embedded images: {len(images)}")
        print(f"Vector drawings: {len(drawings)}")
        print(f"Page dimensions: {page.rect.width:.0f} x "
              f"{page.rect.height:.0f}")

        if page_number == 1:
            pixmap = page.get_pixmap(
                matrix=pymupdf.Matrix(1.5, 1.5),
                alpha=False,
            )
            pixmap.save("backend/page_preview.png")
            print("Saved preview: backend/page_preview.png")
