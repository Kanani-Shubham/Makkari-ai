import { NextRequest, NextResponse } from 'next/server';
import { VoiceRegistry } from '@/lib/ai/voice/voice-engine';
import { createClient } from '@/lib/supabase/server';
import { decryptKey } from '@/lib/ai/encryption';

export async function POST(req: NextRequest) {
  try {
    const { text, voice = 'marin', speed = 1.05, customApiKey, messageId, chunkId, turnId } = await req.json();

    if (!text || typeof text !== 'string' || !text.trim()) {
      return NextResponse.json({ error: 'Text parameter is required' }, { status: 400 });
    }

    if (text.length > 4000) {
      return NextResponse.json({ error: 'Text exceeds maximum length of 4000 characters' }, { status: 400 });
    }

    const cleanText = text
      .replace(/```[\s\S]*?```/g, 'I have provided the code below.')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/#+\s*/g, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/<[^>]+>/g, '')
      .trim();

    if (!cleanText) {
      return NextResponse.json({ error: 'No speakable text' }, { status: 400 });
    }

    // 1. Resolve canonical voice and validated provider ID
    const voiceDef = VoiceRegistry.getVoice(voice);
    const effectiveOpenAIVoice = voiceDef.providerVoiceId;
    const chosenSpeed = Math.min(2.0, Math.max(0.5, speed || 1.05));

    // 2. Structured telemetry logging
    console.log(`[VOICE_PIPELINE] tts requested chunkId=${chunkId || 'n/a'} turnId=${turnId || 'n/a'} length=${cleanText.length}`);
    console.log(`[VOICE] UI selected: ${voiceDef.displayName} | Canonical ID: ${voiceDef.id} | Provider Voice ID: ${effectiveOpenAIVoice}`);

    let openAiKey = customApiKey || process.env.OPENAI_API_KEY;

    if (!openAiKey) {
      try {
        const supabase = await createClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (user) {
          const { data: keyRecord } = await supabase
            .from('user_api_keys')
            .select('encrypted_key, iv')
            .eq('user_id', user.id)
            .eq('provider', 'openai')
            .single();
          if (keyRecord) {
            openAiKey = await decryptKey(keyRecord.encrypted_key, keyRecord.iv);
          }
        }
      } catch {
        // Safe fallthrough
      }
    }

    // 3. Attempt synthesis via OpenAI neural TTS API
    if (openAiKey) {
      try {
        const response = await fetch('https://api.openai.com/v1/audio/speech', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${openAiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: 'tts-1',
            input: cleanText,
            voice: effectiveOpenAIVoice,
            speed: chosenSpeed,
            response_format: 'mp3',
          }),
        });

        if (response.ok) {
          const audioBuffer = await response.arrayBuffer();
          console.log(`[VOICE_TTS] Generated audio with provider voice "${effectiveOpenAIVoice}" for "${voiceDef.displayName}"`);
          return new NextResponse(audioBuffer, {
            headers: {
              'Content-Type': 'audio/mpeg',
              'Cache-Control': 'private, no-transform, max-age=3600',
            },
          });
        } else {
          const errText = await response.text();
          console.warn(`[VOICE_TTS] OpenAI TTS response not ok (${response.status}):`, errText);
        }
      } catch (err) {
        console.warn('[VOICE_TTS] OpenAI TTS request failed:', err);
      }
    }

    // 4. Return structured fallback metadata with voice-specific acoustics
    return NextResponse.json(
      {
        fallback: true,
        text: cleanText,
        voice: voiceDef.id,
        providerVoiceId: effectiveOpenAIVoice,
        gender: voiceDef.gender,
        style: voiceDef.style,
        browserPitch: voiceDef.browserPitch,
        browserRate: voiceDef.browserRate,
        speed: chosenSpeed,
      },
      { status: 200 }
    );
  } catch (error: any) {
    console.error('[VOICE_TTS] Error:', error);
    return NextResponse.json({ error: error.message || 'TTS generation failed' }, { status: 500 });
  }
}
