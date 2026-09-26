import os
import sys

def main():
    print("Installing packages might be required before this script runs natively.")
    try:
        from datasets import load_dataset
        print("Downloading All-Daily-News from Hugging Face...")
        dataset = load_dataset("paperswithbacktest/All-Daily-News", split="train")
        print(f"Successfully downloaded and cached dataset with {len(dataset)} records.")
    except Exception as e:
        print(f"Error downloading dataset: {e}")

if __name__ == "__main__":
    main()
