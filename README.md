# WhatsApp ↔ n8n Gateway (openwa)

Integra WhatsApp con **n8n** usando [open-wa/wa-automate](https://github.com/open-wa/wa-automate-nodejs).

```
WhatsApp ──► gateway (openwa) ──► n8n Webhook Trigger
   n8n HTTP Request node ──► gateway REST API ──► WhatsApp
```

## Avvio rapido

```bash
cp .env.example .env
# Modifica .env con le tue credenziali
docker compose up -d --build
docker compose logs -f whatsapp-gateway   # Aspetta il QR code
```

Scansiona il QR code con l'app WhatsApp → **Dispositivi collegati → Collega un dispositivo**.

## Accesso a n8n

Apri [http://localhost:5678](http://localhost:5678) e accedi con le credenziali in `.env`.

---

## Configurazione n8n

### 1 – Ricevere messaggi WhatsApp in n8n

1. Crea un nuovo workflow
2. Aggiungi un nodo **Webhook** come trigger
3. Imposta il path su `whatsapp` (URL risultante: `http://n8n:5678/webhook/whatsapp`)
4. Copia l'URL e incollalo in `.env` come `N8N_WEBHOOK_URL`
5. Riavvia il gateway: `docker compose restart whatsapp-gateway`

Il payload ricevuto dal webhook avrà questa struttura:

```json
{
  "from": "393331234567@c.us",
  "to": "me",
  "body": "Ciao!",
  "type": "chat",
  "timestamp": 1234567890,
  "isGroupMsg": false,
  "sender": "Mario Rossi",
  "messageId": "ABCDEF123"
}
```

### 2 – Inviare messaggi WhatsApp da n8n

Aggiungi un nodo **HTTP Request** con:

| Campo        | Valore                              |
|--------------|-------------------------------------|
| Method       | POST                                |
| URL          | `http://whatsapp-gateway:3000/send-text` |
| Auth         | Basic Auth → `admin` / `changeme`   |
| Body         | JSON                                |

Body di esempio:

```json
{
  "to": "393331234567@c.us",
  "message": "{{ $json.risposta }}"
}
```

> **Nota:** Il numero va sempre nel formato `[prefisso internazionale][numero]@c.us`  
> Es. Italia: `393331234567@c.us`

### Endpoint disponibili

| Metodo | Path          | Descrizione                   |
|--------|---------------|-------------------------------|
| GET    | `/status`     | Stato del client WhatsApp     |
| POST   | `/send-text`  | Invia un messaggio di testo   |
| POST   | `/send-image` | Invia un'immagine da URL      |

---

## Esempio di flow n8n: Echo-bot

```
Webhook ──► Function (estrai body) ──► HTTP Request (send-text)
```

Nel nodo **HTTP Request** usa come `message`:

```
{{ $('Webhook').item.json.body }}
```

e come `to`:

```
{{ $('Webhook').item.json.from }}
```

## Sviluppo locale (senza Docker)

```bash
npm install
cp .env.example .env
node server.js
```

La prima volta verrà mostrato il QR code nel terminale.
