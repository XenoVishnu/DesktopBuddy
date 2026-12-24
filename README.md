# Desktop-Begleiter

Ein kleiner KI-Begleiter, der unten rechts auf deinem Desktop schwebt, dich begrüßt, in Sprechblasen antwortet und die Antworten vorliest.

## Starten (Windows)

1. Node.js installieren, falls noch nicht da: https://nodejs.org (LTS).
2. Doppelklick auf `start.bat`. Beim ersten Mal werden die Abhängigkeiten installiert (dauert kurz).
3. Rechtsklick auf die Figur → **Einstellungen** → Anthropic API-Schlüssel eintragen (bekommst du unter https://console.anthropic.com). Der Schlüssel wird verschlüsselt gespeichert. Alternativ die Umgebungsvariable `ANTHROPIC_API_KEY` setzen.

## Lokales Modell mit Ollama (ohne API-Schlüssel)

1. Ollama installieren: https://ollama.com und ein Modell laden, z. B. `ollama pull llama3.2` (für Deutsch gut: `qwen3:8b` oder `mistral`).
2. Rechtsklick auf die Figur → Einstellungen → **KI-Modell: Lokales Modell (Ollama)**.
3. Das Modell aus der Liste wählen (oder „Modelle neu laden“) und speichern.

Die Adresse ist standardmäßig `http://localhost:11434`. Denk-Ausgaben (`<think>…</think>`) von Modellen wie qwen3 oder deepseek-r1 werden ausgeblendet.

## Bedienung

- **Linksklick** auf die Figur: Eingabefeld öffnen/schließen. Enter schickt die Nachricht, Esc schließt.
- **Ziehen**: Figur verschieben.
- **Rechtsklick**: Menü (Einstellungen, Unterhaltung vergessen, Verstecken, Beenden).
- **Tray-Symbol** (unten rechts in der Taskleiste): Zeigen/Verstecken, zurück in die Ecke, Beenden.
- Durchsichtige Bereiche lassen Klicks zum Desktop durch.

## Eigene Figur

Einstellungen → **Eigenes Bild → Wählen…**. PNG mit transparentem Hintergrund oder animiertes GIF/APNG/WebP funktionieren am besten. Die Figur schwebt, hüpft beim Klicken und wippt beim Sprechen.

## Stimme

Nutzt die Windows-Sprachausgabe. Am natürlichsten klingen die deutschen „Natural“-Stimmen (Windows-Einstellungen → Zeit und Sprache → Sprache → Deutsch → Sprachpakete / Stimmen). In den Einstellungen kannst du eine bestimmte Stimme wählen.

## Technik

Electron, `@anthropic-ai/sdk`, Modell `claude-opus-5-5` mit niedrigem Aufwand für schnelle Antworten. Persönlichkeit und Name sind in den Einstellungen frei anpassbar.
