/**
 * Phase 3: Voice Assistant Service (Speech-to-Text & Optional Text-to-Speech)
 * Uses your existing GEMINI_API_KEY — no extra paid Whisper/Cloud key needed!
 *
 * Supported languages: English (en), Amharic (am), Afaan Oromo (om).
 * Includes strict safety limits (max duration, max file size, timeouts) and
 * clean text fallback whenever voice synthesis isn't available.
 */

const MAX_AUDIO_BYTES = 4 * 1024 * 1024 // 4 MB safety cap

export function isVoiceEnabled() {
  return String(process.env.VOICE_ENABLED ?? 'true').toLowerCase() !== 'false'
}

export function isVoiceReplyEnabled() {
  return (
    isVoiceEnabled() &&
    String(process.env.VOICE_REPLY_ENABLED ?? 'true').toLowerCase() !== 'false'
  )
}

export function getMaxVoiceSeconds() {
  const n = Number.parseInt(process.env.MAX_VOICE_SECONDS, 10)
  return Number.isFinite(n) && n >= 5 && n <= 180 ? n : 45
}

/**
 * Downloads a Telegram voice message (.ogg Opus) into a Node Buffer safely.
 */
export async function downloadTelegramVoice(ctx, fileId) {
  const link = await ctx.telegram.getFileLink(fileId)
  const response = await fetch(link.href, {
    signal: AbortSignal.timeout(15000),
  })

  if (!response.ok) {
    throw new Error(`Failed to download voice file (${response.status})`)
  }

  const arrayBuffer = await response.arrayBuffer()
  const buffer = Buffer.from(arrayBuffer)
  if (buffer.length > MAX_AUDIO_BYTES) {
    throw new Error('Voice file is too large.')
  }
  return buffer
}

/**
 * Transcribes an audio buffer using Gemini multimodal audio and detects
 * whether the speaker used English (en), Amharic (am), or Afaan Oromo (om).
 */
export async function transcribeAndDetectAudio(audioBuffer, mimeType = 'audio/ogg', preferredLang = 'auto') {
  const apiKey = process.env.GEMINI_API_KEY?.trim()
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is required for voice transcription.')
  }
  if (!audioBuffer || audioBuffer.length === 0) {
    throw new Error('Audio buffer is empty.')
  }

  const model = process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite'
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`

  const langHint =
    preferredLang === 'am'
      ? 'The speaker prefers Amharic (አማርኛ), but accurately transcribe whatever they actually said.'
      : preferredLang === 'om'
        ? 'The speaker prefers Afaan Oromo (Qubee Latin script), but accurately transcribe whatever they actually said.'
        : preferredLang === 'en'
          ? 'The speaker prefers English, but accurately transcribe whatever they actually said.'
          : 'The speaker may be speaking English, Amharic (አማርኛ), or Afaan Oromo (Qubee Latin script).'

  const instruction = [
    'Transcribe this short audio clip accurately.',
    langHint,
    'Return ONLY a raw JSON object with no markdown fences and no extra text:',
    '{"transcript":"exact words spoken or empty string if unclear","language":"en" | "am" | "om"}',
  ].join(' ')

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    signal: AbortSignal.timeout(25000),
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [
            { text: instruction },
            {
              inline_data: {
                mime_type: mimeType || 'audio/ogg',
                data: audioBuffer.toString('base64'),
              },
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 400,
      },
    }),
  })

  if (!response.ok) {
    const bodyText = await response.text()
    let reason = bodyText.slice(0, 180)
    try {
      const parsed = JSON.parse(bodyText)
      if (parsed?.error?.message) reason = parsed.error.message
    } catch {
      // Keep raw snippet
    }
    throw new Error(`Gemini STT error (${response.status}): ${reason}`)
  }

  const data = await response.json()
  const rawText = data?.candidates?.[0]?.content?.parts
    ?.map((part) => part.text || '')
    .join('')
    .trim()

  if (!rawText) {
    return { transcript: '', language: preferredLang === 'auto' ? 'en' : preferredLang }
  }

  const cleaned = rawText.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/\s*```$/, '').trim()

  try {
    const parsed = JSON.parse(cleaned)
    const lang = ['en', 'am', 'om'].includes(parsed.language)
      ? parsed.language
      : preferredLang === 'auto'
        ? 'en'
        : preferredLang
    return {
      transcript: String(parsed.transcript || '').trim(),
      language: lang,
    }
  } catch {
    // Fallback if model returned plain transcript text instead of JSON
    return {
      transcript: cleaned.slice(0, 800),
      language: preferredLang === 'auto' ? 'en' : preferredLang,
    }
  }
}

/**
 * Strips markdown, bullets, URLs, and excessive symbols so TTS sounds natural.
 */
export function cleanTextForSpeech(text) {
  return String(text || '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[*_`~#>]+/g, ' ')
    .replace(/[•\-–—]+/g, ', ')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 700)
}

/**
 * Wraps raw 16-bit mono PCM bytes into a playable WAV Buffer.
 */
export function wrapPcmAsWav(pcmBuffer, sampleRate = 24000, channels = 1, bitsPerSample = 16) {
  const byteRate = (sampleRate * channels * bitsPerSample) / 8
  const blockAlign = (channels * bitsPerSample) / 8
  const header = Buffer.alloc(44)

  header.write('RIFF', 0)
  header.writeUInt32LE(36 + pcmBuffer.length, 4)
  header.write('WAVE', 8)
  header.write('fmt ', 12)
  header.writeUInt32LE(16, 16) // PCM chunk size
  header.writeUInt16LE(1, 20) // PCM format
  header.writeUInt16LE(channels, 22)
  header.writeUInt32LE(sampleRate, 24)
  header.writeUInt32LE(byteRate, 28)
  header.writeUInt16LE(blockAlign, 32)
  header.writeUInt16LE(bitsPerSample, 34)
  header.write('data', 36)
  header.writeUInt32LE(pcmBuffer.length, 40)

  return Buffer.concat([header, pcmBuffer])
}

/**
 * Attempts optional Text-to-Speech using Gemini TTS API.
 * Returns { buffer, mimeType, filename } or null on fallback (never throws).
 */
export async function synthesizeVoiceAudio(text, lang = 'en', bypassEnvFlag = true) {
  if (!bypassEnvFlag && !isVoiceReplyEnabled()) return null
  const apiKey = process.env.GEMINI_API_KEY?.trim()
  if (!apiKey) return null

  const speechText = cleanTextForSpeech(text)
  if (!speechText) return null

  const ttsModel = process.env.GEMINI_TTS_MODEL?.trim() || 'gemini-2.5-flash-preview-tts'
  const voiceName = process.env.GEMINI_TTS_VOICE?.trim() || 'Kore'
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(ttsModel)}:generateContent`

  const promptLead =
    lang === 'am'
      ? 'Read this Amharic text clearly, warmly, and naturally:'
      : lang === 'om'
        ? 'Read this Afaan Oromo text clearly, warmly, and naturally:'
        : 'Read this reply clearly, warmly, and naturally:'

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      signal: AbortSignal.timeout(20000),
      body: JSON.stringify({
        contents: [{ parts: [{ text: `${promptLead} ${speechText}` }] }],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
        },
      }),
    })

    if (!response.ok) {
      const snippet = (await response.text()).slice(0, 160)
      console.warn(`[Voice TTS] Fallback to text (${response.status}): ${snippet}`)
      return null
    }

    const data = await response.json()
    const inlineData = data?.candidates?.[0]?.content?.parts?.[0]?.inlineData
    if (!inlineData?.data) return null

    const rawBytes = Buffer.from(inlineData.data, 'base64')
    const rawMime = String(inlineData.mimeType || 'audio/L16;rate=24000')

    if (rawMime.includes('L16') || rawMime.includes('pcm')) {
      const rateMatch = rawMime.match(/rate=(\d+)/i)
      const sampleRate = rateMatch ? Number.parseInt(rateMatch[1], 10) : 24000
      return {
        buffer: wrapPcmAsWav(rawBytes, sampleRate),
        mimeType: 'audio/wav',
        filename: 'reply.wav',
      }
    }

    return {
      buffer: rawBytes,
      mimeType: rawMime,
      filename: rawMime.includes('ogg') ? 'reply.ogg' : 'reply.wav',
    }
  } catch (error) {
    console.warn('[Voice TTS] Fallback to text:', error.message)
    return null
  }
}
