import pymupdf

PDF_PATH = (
    "backend/uploads/"
    "Knowledge_Graph_Service_Documentation 2.pdf"
)

PAGE_NUMBER = 8  # Human-readable page number, starting at 1

with pymupdf.open(PDF_PATH) as document:
    page = document[PAGE_NUMBER - 1]

    print(f"Page: {PAGE_NUMBER}")
    print(f"Text:\n{page.get_text()[:2000]}")
    print(f"\nEmbedded images: {len(page.get_images(full=True))}")
    print(f"Vector drawings: {len(page.get_drawings())}")

    # Render at 2x resolution for a clearer preview.
    pixmap = page.get_pixmap(
        matrix=pymupdf.Matrix(2, 2),
        alpha=False,
    )

    output_path = "backend/page_8_preview.png"
    pixmap.save(output_path)

    print(f"\nImage saved to: {output_path}")
    print(f"Image dimensions: {pixmap.width} x {pixmap.height}")
