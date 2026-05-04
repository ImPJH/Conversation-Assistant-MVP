/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Users, Heart, GraduationCap, Briefcase, Smile, MessageSquareText } from 'lucide-react';

export type Environment = 'Friends' | 'Crush' | 'Professor' | 'Client' | 'Family' | 'Other';
export type Mood = 'Sweet' | 'Funny' | 'Comforting' | 'Formal' | 'Sad' | 'Sarcastic';

export interface UserProfile {
  gender: 'Female' | 'Male' | 'Non-binary' | 'Other';
  age?: string;
}

export interface MessageEmotion {
  label: string;
  confidence: number;
}

export type AdviceType = 'reply' | 'pivot';

export interface SmartAdvice {
  type: AdviceType;
  suggestions: string[];
  reasoning: string;
  emotion?: MessageEmotion;
  sentimentScore?: number; // -100 to 100
  moodAlignment?: number;
  goalProgress?: number;
}

export interface GenerationResult {
  responses: string[];
  emotion?: MessageEmotion;
  sentimentScore?: number; // -100 to 100
  moodAlignment?: number;
  goalProgress?: number;
}

export const ENVIRONMENTS: { value: Environment; icon: any }[] = [
  { value: 'Friends', icon: Users },
  { value: 'Crush', icon: Heart },
  { value: 'Professor', icon: GraduationCap },
  { value: 'Client', icon: Briefcase },
  { value: 'Family', icon: Smile },
  { value: 'Other', icon: MessageSquareText },
];

export const MOOD_METADATA: Record<Mood, { label: string; description: string }> = {
  Sweet: { label: 'Sweet & Cute', description: 'Charming and cute tone to make them happy.' },
  Funny: { label: 'Funny & Witty', description: 'Humorous and playful to make them laugh.' },
  Comforting: { label: 'Comforting', description: 'Empathetic and soothing to provide emotional support.' },
  Formal: { label: 'Polite & Formal', description: 'Respectful, professional, and well-mannered.' },
  Sad: { label: 'Sad & Vulnerable', description: 'Expressing hurt or sadness to elicit sympathy.' },
  Sarcastic: { label: 'Sarcastic', description: 'Passive-aggressive or biting to show dissatisfaction.' },
};

export const MOODS: Mood[] = ['Sweet', 'Funny', 'Comforting', 'Formal', 'Sad', 'Sarcastic'];

export interface PersonaConfig {
  context: string;
  environment: Environment;
  mood: Mood;
  userProfile: UserProfile;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: number;
  suggestions?: string[];
  emotion?: MessageEmotion;
  sentimentScore?: number; // -100 to 100
  moodAlignment?: number;
  goalProgress?: number;
}

export interface ImprovementArea {
  point: string;
  reason: string;
}

export interface ChatReport {
  targetMoodSwing: string;
  targetOverallIntent: string;
  userOverallIntent: string;
  improvements: ImprovementArea[];
  successMetrics: {
    isSuccess: boolean;
    percentage: number;
    description: string;
  };
}
