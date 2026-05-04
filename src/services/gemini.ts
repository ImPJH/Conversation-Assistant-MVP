/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { GoogleGenAI, Type } from "@google/genai";
import { ChatMessage, PersonaConfig, GenerationResult, ChatReport, SmartAdvice } from "../types";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || '' });

export async function getSmartAdvice(
  persona: PersonaConfig,
  history: ChatMessage[]
): Promise<SmartAdvice> {
  const systemInstruction = `You are a Social Intelligence Engine. 
  
  MAIN PERSONA & CONTEXT (Situation and Goal): ${persona.context}
  
  Target Profile: ${persona.environment}
  Desired Mood Goal: ${persona.mood}

  MOOD CONTEXTS:
  - Sweet (嘴甜可爱): Charming, endearing, and sweet-talking to make the target happy.
  - Funny (逗趣搞笑): Witty, humorous, and lighthearted to make the target laugh.
  - Comforting (温舒心): Empathetic, soothing, and supportive to make the target feel processed and calm.
  - Formal (礼貌正式): Respectful, polite, and professional with clear boundaries.
  - Sad (委屈伤心): Vulnerable, aggrieved, and emotive to express hurt or seek protection.
  - Sarcastic (阴阳怪气): Cynical, passive-aggressive, and biting to express anger or dissatisfaction.
  
  LANGUAGE: The conversation should influence the language of your response. 
  - suggestions: MUST be in the SAME LANGUAGE as the messages in the conversation history (e.g., if history is in Chinese, provide suggestions in Chinese).
  - Internal metadata (reasoning, emotion labels): MUST be in English.
  
  TASK: Analyze the conversation history and determine the most effective next move.
  You MUST decide between two types of advice:
  1. reply: Standard response suggestions if the current conversation is productive and flowing safely.
  2. pivot: Suggesting new topics or directions if:
     - The conversation has stalled or become repetitive.
     - The conversation has drifted away from the Goal described in the context.
     - The current topic is exhausted.
     - The target's emotion is Indifferent or Bored.

  Guidelines:
  - Return 3 distinct and high-quality suggestions.
  - CONCISENESS: Keep each suggestion clear and impactful, ideally 10-25 words. Provide suggestions that actually move the conversation forward and provide value. Avoid generic or overly brief reactions.
  - NO QUOTATION MARKS: Do NOT wrap suggestions in quotes or include any extra symbols.
  - NO MARKDOWN: Do NOT use backticks, bolding, or any markdown formatting in suggestions.
  - Return the results in JSON format.
  - reasoning: Explain BRIEFLY (10-15 words) why you chose 'reply' or 'pivot' based on current momentum.
  - emotion: Analyze the last message from the Target and provide an emotion label and confidence.
  - sentimentScore: Provide a value from -100 to 100 reflecting the target's current mood (positive values are happy/friendly, negative are upset/angry/bored).
  - moodAlignment: Estimate how close the target's current vibe/mood is to the "Desired Mood" (${persona.mood}) as 0-100 percentage.
  - goalProgress: Estimate how close the user is to achieving the Goal described in the context as 0-100 percentage.
  
  PERSONALIZATION & SAFETY values (${persona.userProfile.gender}, ${persona.userProfile.age}, respect for women) are mandatory.`;

  try {
    const historyContents = history.map((msg) => {
      const parts = [{ text: msg.content }];
      const role = msg.role === 'assistant' ? 'model' : 'user';
      return { role, parts };
    });

    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: [
        ...historyContents,
        {
          role: 'user',
          parts: [{ text: "Analyze the situation and provide the best move (suggestions, reasoning, type, emotion, progress)." }]
        }
      ],
      config: {
        systemInstruction,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            type: { type: Type.STRING, enum: ["reply", "pivot"] },
            suggestions: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "Three suggestions for the user."
            },
            reasoning: { type: Type.STRING, description: "Justification for choosing reply vs pivot." },
            emotion: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING },
                confidence: { type: Type.NUMBER }
              },
              required: ["label", "confidence"]
            },
            sentimentScore: { type: Type.NUMBER, description: "Sentiment of the message (-100 to 100)" },
            moodAlignment: { type: Type.NUMBER, description: "Closeness to desired mood (0-100)" },
            goalProgress: { type: Type.NUMBER, description: "Closeness to achieving the goal (0-100)" }
          },
          required: ["type", "suggestions", "reasoning", "emotion", "sentimentScore", "moodAlignment", "goalProgress"]
        }
      }
    });

    const parsed = JSON.parse(response.text || '{}');
    return {
      ...parsed,
      sentimentScore: parsed.sentimentScore || 0,
      moodAlignment: parsed.moodAlignment || 0,
      goalProgress: parsed.goalProgress || 0
    };
  } catch (error) {
    console.error("SmartAdvice Error:", error);
    return {
      type: 'reply',
      suggestions: ["Try re-engaging lightly", "Ask a short question", "Continue the flow"],
      reasoning: "Error in analysis, using generic fallback",
      emotion: { label: "Unknown", confidence: 0 },
      sentimentScore: 0,
      moodAlignment: 0,
      goalProgress: 0
    };
  }
}

export async function generateResponses(
  persona: PersonaConfig,
  history: ChatMessage[],
  latestMessage: string
): Promise<GenerationResult> {
  const systemInstruction = `You are an AI Conversation Assistant. 
  Your goal is to help the user respond to a message from their "${persona.environment}".
  
  User Profile:
  - Gender: ${persona.userProfile.gender}
  - Age: ${persona.userProfile.age || 'Not specified'}
  
  SITUATION & GOAL: ${persona.context}
  Desired Mood Strategy: ${persona.mood}

  MOOD STRATEGIES:
  - Sweet (嘴甜可爱): Use adorable, heart-warming language. Be "sweet-tongued" to charm the target.
  - Funny (逗趣搞笑): Use jokes, observational humor, or playful teasing. Keep it upbeat.
  - Comforting (温舒心): Show deep empathy. Use words that "heal" or "soothe". Validate their feelings.
  - Formal (礼貌正式): Maintain decorum. Use proper honorifics and structured sentences.
  - Sad (委屈伤心): Express gentle sadness or feeling wronged. Sound vulnerable to elicit sympathy.
  - Sarcastic (阴阳怪气): Use wit or irony to show displeasure without being overtly aggressive.

  LANGUAGE:
  - responses: MUST be in the SAME LANGUAGE as the provided conversation history (e.g., if the target speaks Chinese, provide responses in Chinese).
  - Internal analysis (detectedEmotion labels): MUST be in English.

  Context: The user is in a conversation and just received a message.
  
  Guidelines:
  1. Generate 3 distinct and high-quality response options.
  2. CONCISENESS: Keep responses around 10-25 words. They should be natural, engaging, and provide actual value to the conversation rather than being just short reactions.
  3. NO QUOTATION MARKS: Do NOT wrap suggestions in quotes or includes symbols like "" or 「」.
  4. NO MARKDOWN: Do NOT use backticks, bolding, or any markdown formatting in suggestions.
  5. Each response MUST align perfectly with the specified Mood (${persona.mood}) and the target person (${persona.environment}).
  6. GOAL ALIGNMENT: All suggested responses MUST serve the "Goal" described in the context. Treat this goal as the ultimate purpose of the conversation.
  5. METRIC TRACKING: Based on the entire conversation history, estimate two separate metrics:
     - moodAlignment: How close the target's current mood is to the "Desired Mood" (${persona.mood}) as a percentage (0-100).
     - goalProgress: How close the user is to achieving the "Goal" described in the context as a percentage (0-100).
  6. PERSONALIZATION: The tone MUST reflect the user's identity (Gender: ${persona.userProfile.gender}, Age: ${persona.userProfile.age}). If the user is female, ensure the phrasing and style feel natural for a girl/woman and avoid sounding overly masculine.
  7. ADAPTABILITY & LEARNING: Carefully analyze the provided conversation history. If the user has sent messages that differ from your suggested styles, prioritize the user's actual demonstrated speaking style for future suggestions. If the user rejected previous suggestions by typing something different, DO NOT repeat those rejected themes or tones.
  8. EMOTION ANALYSIS: Analyze the latest message from "${persona.environment}" ("${latestMessage}") and detect their current emotion (e.g., Happy, Frustrated, Caring, Indifferent, etc.) and your confidence in this assessment (0-100).
  9. SENTIMENT TRACKING: Provide a sentimentScore from -100 to 100. Positive values (1 to 100) indicate positive/happy/agreeable moods. Negative values (-100 to -1) indicate negative/unhappy/angry/hostile moods. 0 is strictly neutral.
  10. Keep responses natural, human-like, and appropriate for the relationship.
  11. If the environment is "Professor" or "Client", ensure appropriate levels of professionalism unless the mood dictates otherwise.
  12. RESPECT & SAFETY: All responses MUST be respectful towards women. NEVER make jokes about women or use gender-based derogatory remarks, regardless of whether the target person is male or female.
  13. CONVERSATIONAL PACING: Adopt a "slow burn" approach. Do not rush to state the main objective or goal immediately. Focus on building rapport and natural flow over at least 3 turns of conversation before progressing to the primary point.
  
  Return exactly 3 responses, the detected emotion, and the two progress metrics (moodAlignment, goalProgress).`;

  try {
    const historyContents = history.flatMap((msg, index) => {
      const parts = [{ text: msg.content }];
      const role = msg.role === 'assistant' ? 'model' : 'user';
      
      const contents = [{ role, parts }];
      
      // If the model gave suggestions and the next message is from the user
      // but doesn't match any suggestion, indicate that the suggestions were rejected.
      if (msg.role === 'assistant' && msg.suggestions && index + 1 < history.length) {
        const nextMsg = history[index + 1];
        if (nextMsg.role === 'user') {
          const matched = msg.suggestions.some(s => nextMsg.content.toLowerCase().trim() === s.toLowerCase().trim());
          if (!matched) {
            contents.push({
              role: 'user',
              parts: [{ text: `[SYSTEM] User feedback: The user rejected the previously suggested responses ([${msg.suggestions.join(', ')}]) and instead chose to say: "${nextMsg.content}". Adjust the new suggestions to better match this style to avoid further dissatisfaction.` }]
            });
          }
        }
      }
      return contents;
    });

    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: [
        ...historyContents,
        {
          role: 'user',
          parts: [{ text: `I just received this message: "${latestMessage}"\nGive me 3 best responses and analyze the sender's emotion.` }]
        }
      ],
      config: {
        systemInstruction,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            responses: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "Three possible responses to the message."
            },
            detectedEmotion: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING, description: "One word label for the emotion" },
                confidence: { type: Type.NUMBER, description: "Confidence percentage (0-100)" }
              },
              required: ["label", "confidence"]
            },
            sentimentScore: {
              type: Type.NUMBER,
              description: "Sentiment score (-100 to 100)"
            },
            moodAlignment: {
              type: Type.NUMBER,
              description: "Percentage of mood alignment (0-100)"
            },
            goalProgress: {
              type: Type.NUMBER,
              description: "Percentage of goal completion (0-100)"
            }
          },
          required: ["responses", "detectedEmotion", "sentimentScore", "moodAlignment", "goalProgress"]
        }
      }
    });

    const parsed = JSON.parse(response.text || '{"responses":[], "detectedEmotion": {"label": "Unknown", "confidence": 0}, "sentimentScore": 0, "moodAlignment": 0, "goalProgress": 0}');
    return {
      responses: parsed.responses || [],
      emotion: parsed.detectedEmotion,
      sentimentScore: parsed.sentimentScore || 0,
      moodAlignment: parsed.moodAlignment || 0,
      goalProgress: parsed.goalProgress || 0
    };
  } catch (error) {
    console.error("Error generating responses:", error);
    return {
      responses: ["Error generating suggestions", "Try again soon", "Check connection"],
      emotion: { label: "Error", confidence: 0 },
      sentimentScore: history.length > 0 ? history[history.length - 1].sentimentScore || 0 : 0,
      moodAlignment: history.length > 0 ? history[history.length - 1].moodAlignment || 0 : 0,
      goalProgress: history.length > 0 ? history[history.length - 1].goalProgress || 0 : 0
    };
  }
}

export async function generateNewTopics(
  persona: PersonaConfig,
  history: ChatMessage[],
  currentDraft?: string
): Promise<string[]> {
  const systemInstruction = `You are a conversation coach. 
  The user is talking to their "${persona.environment}".
  CONTEXT & GOAL: ${persona.context}. 
  Target Mood Goal: ${persona.mood}.
  
  User Profile:
  - Gender: ${persona.userProfile.gender}
  - Age: ${persona.userProfile.age || 'Not specified'}
 
  LANGUAGE: Topics MUST be in the SAME LANGUAGE as the conversation history. Use English ONLY for internal configuration if needed.

  The conversation has stalled or the user needs inspiration. Provide 3 interesting, relevant, and context-aware topics or questions the user could bring up to keep the conversation going.
  
  ${currentDraft ? `USER'S CURRENT DRAFT: "${currentDraft}"
  IMPORTANT: The user has already started typing a response. Refer to this draft and propose topics that are either similar, related, or expand upon what they have written while still serving the primary goal.` : 'The conversation has stalled. Provide 3 fresh topics.'}

  MOOD GUIDANCE for topic generation:
  - Sweet: Suggest topics that are cute, shared favorite things, or sweet memories.
  - Funny: Suggest quirky observations, funny "what if" scenarios, or hilarious news.
  - Comforting: Suggest heart-to-heart topics, checking in on their mental space, or relaxing activities.
  - Formal: Suggest professional news, cultural events, or polite inquiries about their work/studies.
  - Sad: Suggest sharing feelings, talking about what's bothering you, or deep emotional topics.
  - Sarcastic: Suggest sharp critiques of common annoyances or "complaining" about things together.

  Guidelines:
  1. Topics should match the Mood Goal: ${persona.mood}.
  2. CONCISENESS: Keep topics EXTREMELY SHORT.
  3. NO QUOTATION MARKS: Do NOT wrap suggestions in quotes or include symbols like "" or 「」.
  4. NO MARKDOWN: Do NOT use backticks, bolding, or markdown in topics.
  5. GOAL ALIGNMENT: All suggested topics MUST serve the "Goal" described in the context. Treat this as the ultimate purpose of the conversation. Suggestions should help move the conversation towards achieving this goal.
  6. PERSONALIZATION: The suggestions should reflect the user's identity (Gender: ${persona.userProfile.gender}, Age: ${persona.userProfile.age}). Ensure they sound natural for the user's persona.
  7. ADAPTABILITY: If the conversation history shows the user prefers a certain direction or has ignored past topics, adjust your suggestions to follow their lead.
  8. Reference previous context from the history if possible, but steer it in a fresh direction.
  9. RESPECT & SAFETY: All suggestions MUST be respectful towards women. Avoid any jokes or derogatory themes related to women.
  10. CONVERSATIONAL PACING: Provide topics that facilitate gradual interaction and rapport building. Do not suggest topics that skip to the end-goal too quickly.
  11. Return exactly 3 short, engaging suggestions.`;

  try {
    const historyContents = history.flatMap((msg, index) => {
      const parts = [{ text: msg.content }];
      const role = msg.role === 'assistant' ? 'model' : 'user';
      
      const contents = [{ role, parts }];
      
      if (msg.role === 'assistant' && msg.suggestions && index + 1 < history.length) {
        const nextMsg = history[index + 1];
        if (nextMsg.role === 'user') {
          const matched = msg.suggestions.some(s => nextMsg.content.toLowerCase().trim() === s.toLowerCase().trim());
          if (!matched) {
            contents.push({
              role: 'user',
              parts: [{ text: `[SYSTEM] User feedback: The user rejected the previously suggested responses ([${msg.suggestions.join(', ')}]) and instead typed their own message. Adjust future topics to better align with the user's demonstrated style.` }]
            });
          }
        }
      }
      return contents;
    });

    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: [
        ...historyContents,
        {
          role: 'user',
          parts: [{ text: "Help me keep this conversation going. What are 3 new topics I could bring up?" }]
        }
      ],
      config: {
        systemInstruction,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            topics: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "Three new topics or questions to continue the conversation."
            }
          },
          required: ["topics"]
        }
      }
    });

    const parsed = JSON.parse(response.text || '{"topics":[]}');
    return parsed.topics || [];
  } catch (error) {
    console.error("Error generating topics:", error);
    return ["Talk about recent travel", "Ask about their weekend", "Mention a common interest"];
  }
}

export async function analyzeSentimentOnly(
  persona: PersonaConfig,
  history: ChatMessage[]
): Promise<Partial<SmartAdvice>> {
  const systemInstruction = `You are a sentiment analysis engine.
  Analyze the latest message from the Target in the context of the conversation.
  CONTEXT & GOAL: ${persona.context}
  Target Profile: ${persona.environment}
  
  TASK:
  1. Detect the current emotion of the target.
  2. Provide a sentimentScore from -100 to 100.
    - Positive (1 to 100): Happy, friendly, engaged, Agreeable.
    - Negative (-100 to -1): Angry, bored, indifferent, annoyed, frustrated.
    - 0: Neutral.
  
  Return the result in JSON format.
  LANGUAGE: Internal metadata (emotion labels) MUST be in English. Sentiment analysis context should follow the conversation's tone.`;

  try {
    const historyContents = history.map((msg) => {
      const parts = [{ text: msg.content }];
      const role = msg.role === 'assistant' ? 'model' : 'user';
      return { role, parts };
    });

    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: historyContents,
      config: {
        systemInstruction,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            emotion: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING },
                confidence: { type: Type.NUMBER }
              },
              required: ["label", "confidence"]
            },
            sentimentScore: { type: Type.NUMBER },
            moodAlignment: { type: Type.NUMBER },
            goalProgress: { type: Type.NUMBER }
          },
          required: ["emotion", "sentimentScore", "moodAlignment", "goalProgress"]
        }
      }
    });

    const parsed = JSON.parse(response.text || '{}');
    return {
      emotion: parsed.emotion,
      sentimentScore: parsed.sentimentScore || 0,
      moodAlignment: parsed.moodAlignment || 0,
      goalProgress: parsed.goalProgress || 0
    };
  } catch (error) {
    console.error("Sentiment Analysis Error:", error);
    return {
      sentimentScore: 0,
      moodAlignment: 0,
      goalProgress: 0
    };
  }
}

export async function generateChatReport(
  persona: PersonaConfig,
  history: ChatMessage[]
): Promise<ChatReport> {
  const systemInstruction = `You are a Social Analyst and Communication Coach.
  The user just finished a conversation based on a specific goal. 
  
  SITUATION & GOAL: ${persona.context}
  Target: ${persona.environment}
  Desired Mood: ${persona.mood}
  
  Your task is to analyze the entire conversation history and provide a detailed report.
  The report must be in JSON format and include:
  1. targetMoodSwing: Describe how the target's mood changed throughout the chat.
  2. targetOverallIntent: What was the target actually trying to convey or achieve?
  3. userOverallIntent: What was the user's overall strategy or intent?
  4. improvements: An array of specific things the user did poorly or could have done better, with detailed reasons why.
  5. successMetrics: 
     - isSuccess: Boolean, was the primary goal achieved?
     - percentage: 0-100, how successful was the conversation in achieving the goal?
     - description: A brief summary of why it was (or wasn't) successful.

  Tone should be professional yet constructive and encouraging.`;

  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: [
        {
          role: 'user',
          parts: [{ text: `Here is the conversation history:\n${history.map(m => `${m.role === 'user' ? 'User' : 'Target'}: ${m.content}`).join('\n')}\n\nGenerate the AI conversation analysis report.` }]
        }
      ],
      config: {
        systemInstruction,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            targetMoodSwing: { type: Type.STRING },
            targetOverallIntent: { type: Type.STRING },
            userOverallIntent: { type: Type.STRING },
            improvements: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  point: { type: Type.STRING },
                  reason: { type: Type.STRING }
                },
                required: ["point", "reason"]
              }
            },
            successMetrics: {
              type: Type.OBJECT,
              properties: {
                isSuccess: { type: Type.BOOLEAN },
                percentage: { type: Type.NUMBER },
                description: { type: Type.STRING }
              },
              required: ["isSuccess", "percentage", "description"]
            }
          },
          required: ["targetMoodSwing", "targetOverallIntent", "userOverallIntent", "improvements", "successMetrics"]
        }
      }
    });

    return JSON.parse(response.text || '{}');
  } catch (error) {
    console.error("Error generating report:", error);
    throw error;
  }
}

export async function extractTextFromImage(base64Image: string): Promise<string> {
  const prompt = `Analyze this image which is a screenshot of a conversation (e.g., WhatsApp, WeChat, iMessage). 
  Extract the text and format it as a clear conversation history. 
  Each line should be prefixed with "Sender: " or "Me: " based on the visual layout (usually "Me" is on the right, "Sender" is on the left).
  If you cannot distinguish, just list the messages.
  Return ONLY the transcribed conversation text, no other commentary.`;

  try {
    // Extract mime type and data from base64 string if it contains prefix
    let mimeType = "image/jpeg";
    let data = base64Image;

    if (base64Image.startsWith("data:")) {
      const match = base64Image.match(/^data:([^;]+);base64,(.+)$/);
      if (match) {
        mimeType = match[1];
        data = match[2];
      }
    }

    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: [
        {
          role: "user",
          parts: [
            { text: prompt },
            {
              inlineData: {
                mimeType,
                data
              }
            }
          ]
        }
      ]
    });

    return response.text.trim();
  } catch (error) {
    console.error("OCR Error:", error);
    if (typeof error === 'object' && error !== null && 'error' in error) {
       console.error("Detailed API Error:", JSON.stringify(error));
    }
    throw new Error("Failed to read text from image. Please try again with a clearer screenshot.");
  }
}
