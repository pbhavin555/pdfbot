from sentence_transformers import SentenceTransformer

model = SentenceTransformer("all-MiniLM-L6-v2")

sentences = [
    "The company generated 10 million dollars in revenue.",
    "The company made 10 million dollars.",
    "The weather is very cold today."
]

embeddings = model.encode(sentences)

for sentence, embedding in zip(sentences, embeddings):
    print(sentence)
    print("Vector size:", len(embedding))
    print("First 5 values:", embedding[:5])
    print()