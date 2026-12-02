# WhatsApp Bulk Sender with Video Support

Send WhatsApp messages (text + video) to multiple recipients using an Excel file or text file.

## Features

- 📱 Send text messages with optional video attachments
- 📊 Read recipients from Excel (`.xlsx`) or text file (`.txt`)
- 🎬 Support for default video + per-recipient custom videos
- ✏️ Personalized messages per recipient
- 📝 Detailed send results log

## Quick Start

### 1. Install Dependencies
```bash
npm install
```

### 2. Create Excel Template
```bash
npm run create-template
```
This creates `numbers-template.xlsx` with columns:
- **Phone** - Phone number (required, e.g., 919876543210)
- **Name** - Recipient name (optional)
- **CustomMessage** - Custom message for this person (optional)
- **VideoFile** - Specific video file for this person (optional)
- **Notes** - Your internal notes (ignored)

### 3. Prepare Your Data
Edit `numbers-template.xlsx` with your contacts, or rename it to `numbers.xlsx`.

### 4. Add Video (Optional)
Place your video file as `video.mp4` in the project folder for default video.
- Max size: 16MB (WhatsApp limit)
- Supported formats: MP4 recommended

### 5. Write Your Message
Edit `message.txt` with your default message text.

### 6. Send Messages
```bash
npm run send
```
- Scan QR code with WhatsApp on your phone (first time only)
- Type `YES` to confirm sending
- Messages sent with 8-13 second delays between recipients

## File Priority

The script reads numbers in this order:
1. `numbers.xlsx` (your edited data)
2. `numbers-template.xlsx` (template with sample data)
3. `numbers.txt` (legacy text file, one number per line)

## Excel Column Details

| Column | Required | Description |
|--------|----------|-------------|
| Phone | Yes | Phone number with country code (e.g., 919876543210) |
| Name | No | For personalization/reference |
| CustomMessage | No | Overrides message.txt for this recipient |
| VideoFile | No | Custom video filename (e.g., `custom-video.mp4`) |
| Notes | No | Your private notes, ignored by sender |

## Video Handling

- **Default video**: Place `video.mp4` in project root
- **Per-recipient video**: Specify filename in `VideoFile` column (file must be in project root)
- **Size limit**: 16MB per video (WhatsApp restriction)
- If video not found or too large, falls back to text-only

## Commands

```bash
npm run send           # Send messages
npm run create-template # Create empty Excel template
```

## Output

Results saved to `send-results.txt`:
```
Run: 2026-12-02T10:30:00.000Z
SENT    919876543210    delivered to the phone
SENT    919876543211    read
FAIL    919876543212    not on WhatsApp
```

## Requirements

- Node.js 18+
- Google Chrome or Microsoft Edge installed
- WhatsApp account on your phone

## Notes

- First run requires QR code scan (session saved in `.wwebjs_auth/`)
- Messages sent from YOUR WhatsApp account
- Respect WhatsApp's terms of service and rate limits
- Test with small groups first