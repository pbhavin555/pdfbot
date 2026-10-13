
import json
from urllib.parse import urlencode
from urllib.request import Request, urlopen

API_URL = "http://127.0.0.1:8000/search"
FILENAME = "bhavinresumeUpdated.pdf"
TOP_K = 5

test_cases = [
    {
        "question": "What technical skills are mentioned?",
        "expected_terms": ["React", "JavaScript", "Redux"],
    },
    {
        "question": "What is the Salary Management Portal?",
        "expected_terms": ["Salary Management Portal"],
    },
    {
        "question": "What is the candidate's educational background?",
        "expected_terms": ["Bachelor", "BE", "education"],
    },
]


def evaluate_case(test_case):
    params = urlencode({
        "query": test_case["question"],
        "filename": FILENAME,
    })

    request_url = f"{API_URL}?{params}"
    request = Request(request_url, method="POST")

    with urlopen(request, timeout=60) as response:
        data = json.loads(response.read().decode("utf-8"))

    results = data.get("results", [])[:TOP_K]

    # Simple proxy: does any retrieved chunk contain
    # at least one expected keyword?
    expected_terms = test_case["expected_terms"]

    matched = any(
        term.lower() in result["content"].lower()
        for result in results
        for term in expected_terms
    )

    return matched, results


def main():
    hits = 0

    for case in test_cases:
        matched, results = evaluate_case(case)

        if matched:
            hits += 1

        status = "HIT" if matched else "MISS"

        print(f"\n[{status}] {case['question']}")
        print(f"Retrieved chunks: {len(results)}")

        for index, result in enumerate(results, start=1):
            print(
                f"  {index}. distance={result['distance']:.4f}"
            )
            print(f"     {result['content'][:180]}...")

    total = len(test_cases)
    hit_rate = hits / total if total else 0

    print(f"\nRetrieval Hit Rate@{TOP_K}: {hit_rate:.1%}")
    print(f"Hits: {hits}/{total}")


if __name__ == "__main__":
    main()
