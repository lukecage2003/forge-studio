# Entraîner un modèle sur tes choix

Forge note, dans ton navigateur, chaque proposition de l'assistant que tu acceptes ou refuses. Cet outil s'en sert pour adapter un petit modèle de langage à tes goûts, avec [TRL](https://github.com/huggingface/trl) (Apache-2.0, méthode KTO).

1. Dans Forge : Réglages, « Forge apprend de toi », « Exporter pour entraîner ». Tu obtiens `forge-choix.jsonl`. **Il contient le texte de tes montages** : ne le publie pas.
2. Installe les outils (Python 3.10 ou plus récent) :
   ```bash
   pip install trl==1.20.0 peft==0.22.0
   ```
3. Lance l'entraînement :
   ```bash
   python entrainer.py forge-choix.jsonl
   ```

Il faut au moins 100 choix, dont 10 acceptés et 10 refusés : en dessous, le modèle deviendrait pire. Rien n'est envoyé ; seul le modèle de départ est téléchargé (Qwen3 0.6B, Apache-2.0).

**Ce qui est testé** : 4 étapes sur processeur, avec un modèle miniature et 120 choix fabriqués. L'adaptateur est bien enregistré.
**Non testé** : l'entraînement complet de Qwen3 0.6B, sa durée et le gain réel. Une carte graphique est conseillée.
**Pas encore branché** : Forge n'utilise pas l'adaptateur tout seul. Il faut le fusionner, le convertir en GGUF et le charger dans Ollama ou LM Studio, que Forge sait déjà utiliser.
