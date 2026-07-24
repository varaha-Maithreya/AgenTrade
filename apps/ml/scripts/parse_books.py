import os
import re
from pathlib import Path
from bs4 import BeautifulSoup
import ebooklib
from ebooklib import epub
import fitz  # PyMuPDF for PDF parsing

# Input and Output Directories
INPUT_DIR = Path(r"C:\Users\maitr\.gemini\antigravity\brain\d5b9657b-f84d-44e9-b403-a2aaf4d3bb2c\scratch\books_repo")
OUTPUT_DIR = Path(r"d:\deuscore\AgenTrade\apps\ml\data\books")

def clean_text(html_content):
    """Extract and clean text from HTML content"""
    soup = BeautifulSoup(html_content, 'html.parser')
    text = soup.get_text(separator='\n')
    # Remove multiple blank lines
    text = re.sub(r'\n\s*\n', '\n\n', text)
    return text.strip()

def parse_epub(epub_path):
    """Extract text from an EPUB file"""
    try:
        book = epub.read_epub(epub_path)
        content = []
        for item in book.get_items():
            if item.get_type() == ebooklib.ITEM_DOCUMENT:
                text = clean_text(item.get_content())
                if text:
                    content.append(text)
        return "\n\n".join(content)
    except Exception as e:
        print(f"Error parsing EPUB {epub_path}: {e}")
        return None

def parse_pdf(pdf_path):
    """Extract text from a PDF file"""
    try:
        doc = fitz.open(pdf_path)
        content = []
        for page in doc:
            text = page.get_text()
            if text:
                content.append(text)
        return "\n\n".join(content)
    except Exception as e:
        print(f"Error parsing PDF {pdf_path}: {e}")
        return None

def main():
    print(f"Starting book parsing from {INPUT_DIR}")
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    for file_path in INPUT_DIR.glob('*'):
        if file_path.suffix.lower() == '.epub':
            print(f"Parsing EPUB: {file_path.name}...")
            text = parse_epub(file_path)
        elif file_path.suffix.lower() == '.pdf':
            print(f"Parsing PDF: {file_path.name}...")
            text = parse_pdf(file_path)
        else:
            continue
        
        if text:
            # Create safe filename
            safe_name = re.sub(r'[^a-zA-Z0-9_\-\.]', '_', file_path.stem) + '.txt'
            out_path = OUTPUT_DIR / safe_name
            with open(out_path, 'w', encoding='utf-8') as f:
                f.write(text)
            print(f"Saved -> {out_path.name}")

if __name__ == '__main__':
    main()
