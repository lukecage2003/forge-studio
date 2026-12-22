#!/usr/bin/env python3
"""Train a small language model on the proposals you accepted or refused in Forge.

Uses TRL (Hugging Face, Apache-2.0), KTO method: it learns from « accepted » / « refused » alone, no pairs
needed. Only a small adapter (LoRA) is trained; the base model is not changed. Runs on your computer:
nothing is sent, only the base model is downloaded. See LISEZMOI.md.
"""
import argparse, json, random, sys


def read(path):
    rows = []
    for n, line in enumerate(open(path, encoding="utf-8"), 1):
        if not line.strip():
            continue
        r = json.loads(line)
        if not isinstance(r.get("prompt"), str) or not isinstance(r.get("completion"), str) or not isinstance(r.get("label"), bool):
            sys.exit(f"Ligne {n} illisible : il faut prompt, completion et label.")
        rows.append({k: r[k] for k in ("prompt", "completion", "label")})
    return rows


def main():
    a = argparse.ArgumentParser(description="Entraîner un modèle sur tes choix Forge")
    a.add_argument("choix", help="forge-choix.jsonl, exporté depuis Réglages > IA")
    a.add_argument("--modele", default="Qwen/Qwen3-0.6B", help="modèle de départ")
    a.add_argument("--sortie", default="forge-adaptateur")
    a.add_argument("--passages", type=float, default=2)
    a.add_argument("--etapes", type=int, default=-1, help="arrêter après ce nombre d'étapes (essai)")
    a.add_argument("--minimum", type=int, default=100, help="nombre de choix exigé")
    o = a.parse_args()

    rows = read(o.choix)
    yes = sum(r["label"] for r in rows)
    print(f"{len(rows)} choix : {yes} acceptés, {len(rows) - yes} refusés")
    if len(rows) < o.minimum or yes < 10 or len(rows) - yes < 10:
        sys.exit(f"Pas assez de choix : il en faut {o.minimum}, dont 10 acceptés et 10 refusés. Entraîner sur moins rendrait le modèle pire.")

    import torch
    from datasets import Dataset
    from peft import LoraConfig
    from transformers import AutoModelForCausalLM, AutoTokenizer
    try:
        from trl import KTOConfig, KTOTrainer
    except ImportError:
        from trl.experimental.kto import KTOConfig, KTOTrainer

    random.Random(7).shuffle(rows)
    cut = max(1, len(rows) // 10)
    tok = AutoTokenizer.from_pretrained(o.modele)
    tok.pad_token = tok.pad_token or tok.eos_token
    model = AutoModelForCausalLM.from_pretrained(o.modele, dtype=torch.float32 if not torch.cuda.is_available() else "auto")
    # both sides count the same, however many of each there are
    no = len(rows) - yes
    conf = KTOConfig(
        output_dir=o.sortie, num_train_epochs=o.passages, max_steps=o.etapes, per_device_train_batch_size=2, per_device_eval_batch_size=2,
        gradient_accumulation_steps=4, learning_rate=5e-5, max_length=1536, logging_steps=5, eval_strategy="epoch" if o.etapes < 0 else "no",
        save_strategy="no", report_to=[], seed=7, use_cpu=not torch.cuda.is_available(),
        desirable_weight=max(1.0, no / yes), undesirable_weight=max(1.0, yes / no),
    )
    t = KTOTrainer(model=model, args=conf, train_dataset=Dataset.from_list(rows[cut:]), eval_dataset=Dataset.from_list(rows[:cut]),
                   processing_class=tok, peft_config=LoraConfig(r=16, lora_alpha=32, target_modules="all-linear", task_type="CAUSAL_LM"))
    t.train()
    t.save_model(o.sortie)
    print("Adaptateur enregistré dans", o.sortie)


if __name__ == "__main__":
    main()
