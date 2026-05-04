/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, FormEvent, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { MessageSquareText, Mic, MicOff } from 'lucide-react';
import { Environment, Mood, PersonaConfig, ENVIRONMENTS, MOODS, MOOD_METADATA } from '../types';

interface SetupScreenProps {
  onStart: (config: PersonaConfig) => void;
}

export default function SetupScreen({ onStart }: SetupScreenProps) {
  const [config, setConfig] = useState<PersonaConfig>({
    context: '',
    environment: 'Friends',
    mood: 'Comforting',
    userProfile: {
      gender: 'Female',
      age: '',
    }
  });

  const [isListening, setIsListening] = useState(false);
  const [interimText, setInterimText] = useState('');
  const recognitionRef = useRef<any>(null);

  const toggleListening = useCallback(() => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      setInterimText('');
      return;
    }

    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert('Speech recognition is not supported in this browser.');
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'en-US';

    recognition.onstart = () => {
      setIsListening(true);
    };

    recognition.onresult = (event: any) => {
      let finalTranscript = '';
      let currentInterim = '';

      for (let i = event.resultIndex; i < event.results.length; ++i) {
        if (event.results[i].isFinal) {
          finalTranscript += event.results[i][0].transcript;
        } else {
          currentInterim += event.results[i][0].transcript;
        }
      }

      if (finalTranscript) {
        setConfig(prev => ({
          ...prev,
          context: prev.context + (prev.context.endsWith(' ') || !prev.context ? '' : ' ') + finalTranscript
        }));
      }
      setInterimText(currentInterim);
    };

    recognition.onerror = (event: any) => {
      console.error('Speech recognition error:', event.error);
      setIsListening(false);
      setInterimText('');
    };

    recognition.onend = () => {
      setIsListening(false);
      setInterimText('');
    };

    recognitionRef.current = recognition;
    recognition.start();
  }, [isListening]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (config.context.trim()) {
      onStart(config);
    }
  };

  const genders: PersonaConfig['userProfile']['gender'][] = ['Female', 'Male', 'Non-binary', 'Other'];

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6 overflow-y-auto">
      <motion.div 
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        className="w-full max-w-md bg-white rounded-xl shadow-xl shadow-slate-200/50 border border-slate-200 overflow-hidden my-8"
      >
        <div className="p-8">
          <header className="mb-8 text-center">
            <div className="inline-flex items-center justify-center w-12 h-12 bg-blue-600 rounded-lg mb-4 shadow-lg shadow-blue-200">
              <MessageSquareText size={24} className="text-white" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 mb-1">AI Conversation Assistant</h1>
          </header>

          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="grid grid-cols-2 gap-4">
              <section>
                <label className="block text-xs font-bold text-slate-400 uppercase mb-2">Your Gender</label>
                <select 
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all cursor-pointer font-medium"
                  value={config.userProfile.gender}
                  onChange={(e) => setConfig({ ...config, userProfile: { ...config.userProfile, gender: e.target.value as any } })}
                >
                  {genders.map(g => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </select>
              </section>
              <section>
                <label className="block text-xs font-bold text-slate-400 uppercase mb-2">Your Age</label>
                <input 
                  type="text"
                  placeholder="e.g. 24"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all font-medium"
                  value={config.userProfile.age}
                  onChange={(e) => setConfig({ ...config, userProfile: { ...config.userProfile, age: e.target.value } })}
                />
              </section>
            </div>

            <section>
              <div className="flex items-center justify-between mb-2">
                <label className="block text-xs font-bold text-slate-400 uppercase">Persona & Goal</label>
                <button
                  type="button"
                  onClick={toggleListening}
                  className={`flex items-center gap-1.5 px-2 py-1 rounded-full text-[10px] font-bold transition-all ${
                    isListening 
                      ? 'bg-red-50 text-red-600 border border-red-200 animate-pulse' 
                      : 'bg-slate-100 text-slate-500 border border-slate-200 hover:bg-slate-200'
                  }`}
                >
                  {isListening ? (
                    <>
                      <MicOff size={10} />
                      LISTENING
                    </>
                  ) : (
                    <>
                      <Mic size={10} />
                      VOICE TYPE
                    </>
                  )}
                </button>
              </div>
              <div className="relative">
                <textarea 
                  placeholder="Describe who you are, the situation, and what you want to achieve..."
                  rows={4}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all resize-none pr-10"
                  value={config.context + (interimText ? (config.context ? ' ' : '') + interimText : '')}
                  onChange={(e) => setConfig({ ...config, context: e.target.value })}
                  required
                />
                <AnimatePresence>
                  {isListening && (
                    <motion.div 
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="absolute bottom-2 right-2 flex gap-0.5"
                    >
                      {[1, 2, 3].map((i) => (
                        <motion.div
                          key={i}
                          animate={{ height: [4, 12, 4] }}
                          transition={{ repeat: Infinity, duration: 0.6, delay: i * 0.1 }}
                          className="w-0.5 bg-blue-500 rounded-full"
                        />
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </section>

            <section>
              <label className="block text-xs font-bold text-slate-400 uppercase mb-2">Target Person</label>
              <div className="grid grid-cols-2 gap-2">
                {ENVIRONMENTS.map(({ value, icon: Icon }) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setConfig({ ...config, environment: value })}
                    className={`flex items-center gap-2 px-3 py-2 rounded text-xs font-medium border transition-all ${
                      config.environment === value 
                        ? 'bg-blue-50 text-blue-700 border-blue-500' 
                        : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <Icon size={14} />
                    <span>{value}</span>
                  </button>
                ))}
              </div>
            </section>

            <section>
              <label className="block text-xs font-bold text-slate-400 uppercase mb-2">Mood</label>
              <div className="grid grid-cols-2 gap-2">
                {MOODS.map((mood) => (
                  <button
                    key={mood}
                    type="button"
                    onClick={() => setConfig({ ...config, mood })}
                    className={`px-3 py-2 text-xs font-medium rounded border transition-all flex flex-col items-start gap-0.5 ${
                      config.mood === mood 
                        ? 'bg-blue-50 text-blue-700 border-blue-500' 
                        : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <span className="font-bold">{MOOD_METADATA[mood].label}</span>
                    <span className="text-[9px] text-slate-400 leading-tight text-left">{MOOD_METADATA[mood].description}</span>
                  </button>
                ))}
              </div>
            </section>

            <button 
              type="submit"
              className="w-full py-3 bg-slate-900 text-white text-sm font-bold rounded shadow-lg shadow-slate-200 hover:bg-slate-800 transition-all active:scale-[0.98]"
            >
              Initialize Thread
            </button>
          </form>
        </div>
      </motion.div>
    </div>
  );
}
