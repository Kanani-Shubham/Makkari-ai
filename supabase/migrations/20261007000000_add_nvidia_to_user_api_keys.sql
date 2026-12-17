-- MAKKARI AI — Migration: Add NVIDIA and Puter to user_api_keys check constraint
-- Fixes PostgreSQL error 23514 ("new row for relation user_api_keys violates check constraint user_api_keys_provider_check")

DO $$
BEGIN
    -- Drop existing check constraint if it exists
    IF EXISTS (
        SELECT 1 
        FROM information_schema.table_constraints 
        WHERE constraint_name = 'user_api_keys_provider_check' 
          AND table_name = 'user_api_keys'
    ) THEN
        ALTER TABLE public.user_api_keys DROP CONSTRAINT user_api_keys_provider_check;
    END IF;

    -- Add updated check constraint including nvidia and puter
    ALTER TABLE public.user_api_keys 
        ADD CONSTRAINT user_api_keys_provider_check 
        CHECK (provider IN ('openai', 'gemini', 'anthropic', 'groq', 'openrouter', 'nvidia', 'puter'));
END $$;

-- Seed nvidia provider into public.model_providers table if exists
INSERT INTO public.model_providers (id, provider_key, name, type, status, default_model, enabled_by_default, supported_models)
VALUES (
    'nvidia',
    'nvidia',
    'NVIDIA NIM',
    'cloud',
    'active',
    'openai/gpt-oss-20b',
    true,
    '[
        {"id": "openai/gpt-oss-20b", "name": "OpenAI GPT-OSS 20B", "context": 131072, "tag": "Free Endpoint"},
        {"id": "deepseek-ai/deepseek-v4.1-flash", "name": "DeepSeek V4.1 Flash", "context": 131072, "tag": "Free Endpoint"},
        {"id": "nvidia/nemotron-3.5-lightning-30b-a3b", "name": "Nemotron 3.5 Lightning 30B", "context": 131072, "tag": "Free Endpoint"},
        {"id": "meta/llama-3.3-70b-instruct", "name": "Llama 3.3 70B Instruct", "context": 131072, "tag": "Free Endpoint"}
    ]'::jsonb
)
ON CONFLICT (id) DO UPDATE SET
    supported_models = EXCLUDED.supported_models,
    default_model = EXCLUDED.default_model;
