import { GoogleGenAI } from "@google/genai";
import { EmbeddingCache, embedWithCache } from "./embedding-cache";

const GEMINI_EMBEDDING_MODEL = "gemini-embedding-001";
const LOCAL_EMBEDDING_MODEL = "local-embedding";
const embeddingCache = new EmbeddingCache();
let localEmbeddingModel = LOCAL_EMBEDDING_MODEL;


const parseAiResponse = (response: string) => {
    const cleanJson = response.replace(/```json|```/g, '').trim();
    const parsedResponse = JSON.parse(cleanJson);
    return parsedResponse;
}

export const GEMINI_FREE_MODELS = {
    // מודלים מסדרת 3.1 (הכי חדשים)
    GEMINI_3_1_FLASH_LITE: "gemini-3.1-flash-lite-preview", // הכי מהיר וחסכוני
    GEMINI_3_1_PRO: "gemini-3.1-pro-preview",               // הכי חכם, מכסה נמוכה

    // מודלים מסדרת 3.0
    GEMINI_3_FLASH: "gemini-3-flash-preview",              // איזון מעולה לשימוש יומיומי

    // מודלים מסדרת 2.5
    GEMINI_2_5_FLASH: "gemini-2.5-flash",

    // מודלים מסדרת 1.5 (Stable)
    GEMINI_1_5_FLASH: "gemini-1.5-flash",
    GEMINI_1_5_PRO: "gemini-1.5-pro",

    // מודלי Gemma 4 (Instruction Tuned)
    GEMMA_4_31B: "gemma-4-31b-it",
    GEMMA_4_26B_MOE: "gemma-4-26b-a4b-it",
    GEMMA_4_9B: "gemma-4-9b-it"
} as const;

export const GEMINI_FREE_MODELS_ARR = [
    "gemini-3.8-flash",
    "gemini-3.7-flash",
    "gemini-3.6-flash",
    "gemini-3.5-flash",
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite-preview",
    "gemini-3.1-pro-preview",
    "gemini-3-flash-preview",
    "gemini-2.5-pro",
    "gemini-2.5-flash",
    "gemma-4-26b-a4b-it",
    "gemma-4-31b-it",
] as const;

export const askAi = async <T>(prompt: string): Promise<T | undefined> => {
    try {
        const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
        const response = await ai.models.generateContent({
            model: GEMINI_FREE_MODELS.GEMINI_3_1_FLASH_LITE,
            contents: prompt,

        });

        if (response.text) {
            return parseAiResponse(response.text);
        }
    } catch (error) {
        console.error('Failed to ask ai: ', error);
        throw new Error('Failed to ask ai: ' + error.message);
    }
}

export const askAiV2 = async <T>(
    systemPrompt: string,
    data: any,
    temp: number = 0.7,
    responseSchema?: any
): Promise<T> => {
    try {
        const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });


        const textContent = typeof data === 'object' ? JSON.stringify(data) : String(data);

        const response = await ai.models.generateContent({
            model: GEMINI_FREE_MODELS.GEMINI_2_5_FLASH,
            contents: textContent,
            config: {
                systemInstruction: systemPrompt,
                responseMimeType: 'application/json',
                responseSchema: responseSchema,
                temperature: temp
            }
        });

        if (response.text) {
            return parseAiResponse(response.text);
        } else {
            throw new Error('Failed to ask ai: No response text returned.');
        }
    } catch (error) {
        console.error('Failed to ask ai: ', error);
        throw new Error('Failed to ask ai: ' + error.message);
    }
}

let seedErr = 0
console.log('arr len', GEMINI_FREE_MODELS_ARR.length)
export const askAiSeeder = async <T>(
    systemPrompt: string,
    data: any,
    temp: number = 0.7,
    responseSchema?: any
): Promise<T> => {
    try {
        const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

        const textContent = typeof data === 'object' ? JSON.stringify(data) : String(data);


        const response = await ai.models.generateContent({
            model: GEMINI_FREE_MODELS_ARR[seedErr % GEMINI_FREE_MODELS_ARR.length],
            contents: textContent,
            config: {
                systemInstruction: systemPrompt,
                responseMimeType: 'application/json',
                responseSchema: responseSchema,
                temperature: temp
            }
        });

        if (response.text) {
            return parseAiResponse(response.text);
        } else {
            throw new Error('Failed to ask ai: No response text returned.');
        }
    } catch (error: any) {
        seedErr++
        console.log('seedErr', seedErr)
        console.log('seedErr %', seedErr % GEMINI_FREE_MODELS_ARR.length)
        throw new Error(`Failed to ask ai\nNext Model: ${GEMINI_FREE_MODELS_ARR[seedErr % GEMINI_FREE_MODELS_ARR.length]}:\n ${error.message}`)
    }
}

export const getEmbedding = async (text: string, taskType = "RETRIEVAL_DOCUMENT"): Promise<number[]> => {
    return (await embedText(text, taskType)).values;
};

export const embedText = async (
    text: string,
    taskType = "RETRIEVAL_DOCUMENT",
): Promise<{ values: number[]; cache: "hit" | "miss" }> => {
    const local = process.env.USE_LOCAL_MODEL === "true";
    const model = local ? localEmbeddingModel : GEMINI_EMBEDDING_MODEL;
    const cacheTask = local ? "local" : taskType;
    const result = await embedWithCache(embeddingCache, text, cacheTask, model, async (trimmed) => {
        if (local) return fetchLocalEmbedding(trimmed);
        return fetchGeminiEmbedding(trimmed, taskType);
    });
    if (local && result.model) localEmbeddingModel = result.model;
    return { values: result.values, cache: result.cache };
};

const fetchGeminiEmbedding = async (
    text: string,
    taskType: string,
): Promise<{ values: number[] }> => {
    try {
        const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
        const response = await ai.models.embedContent({
            model: GEMINI_EMBEDDING_MODEL,
            contents: text,
            config: {
                outputDimensionality: 1024,
                taskType: taskType,
            },
        });

        if (!response.embeddings || response.embeddings.length === 0) {
            console.error('Failed to generate embedding: No embeddings returned.');
            throw new Error("Failed to generate embedding: No embeddings returned.");
        }

        return { values: response.embeddings[0].values! };
    } catch (error) {
        console.error('Failed to get embedding: ', error);
        throw new Error('Failed to get embedding: ' + error.message);
    }
};

// הגדרת טיפוס עבור התשובה מהשרת (בתקן OpenAI)
interface EmbeddingResponse {
    object: string;
    data: {
        object: string;
        embedding: number[];
        index: number;
    }[];
    model: string;
    usage: {
        prompt_tokens: number;
        total_tokens: number;
    };
}

export const getLocalEmbedding = async (text: string): Promise<number[]> => {
    return (await fetchLocalEmbedding(text)).values;
}

const fetchLocalEmbedding = async (text: string): Promise<{ values: number[]; model?: string }> => {
    const response = await fetch("http://127.0.0.1:8000/v1/embeddings", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            input: text,
        }),
    });

    if (!response.ok) {
        throw new Error(`Error fetching embedding: ${response.statusText}`);
    }

    const data: EmbeddingResponse = await response.json();

    return { values: data.data[0].embedding, model: data.model };
}

export const askLocalModel = async <T = string>(
    prompt: string,
    schema?: Record<string, unknown>
): Promise<T> => {
    const messages: Array<{ role: string; content: string }> = [];

    if (schema) {
        messages.push({
            role: "system",
            content: "You are a JSON generator. Respond strictly with raw JSON matching the requested structure without markdown.",
        });
    }

    messages.push({ role: "user", content: prompt });

    const bodyPayload: Record<string, unknown> = {
        messages,
        temperature: 0.8,
    };

    if (schema) {
        bodyPayload.response_format = {
            type: "json_object",
            schema: schema,
        };
    }

    const response = await fetch("http://127.0.0.1:8000/v1/chat/completions", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify(bodyPayload),
    });

    if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Error ${response.status}: ${errorText || response.statusText}`);
    }

    const data = await response.json();
    const content: string = data.choices[0].message.content;

    // If no schema was passed, return raw response text
    if (!schema) {
        return content as T;
    }

    // Clean markdown backticks if model wrapped JSON output
    const cleanedJson = content.replace(/```json\s*/gi, "").replace(/```\s*/gi, "").trim();
    return JSON.parse(cleanedJson) as T;
};