/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useRef, useEffect, FormEvent, ChangeEvent } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { jsPDF } from 'jspdf';
import { Send, Loader2, Sparkles, Bot, MessageSquareText, RefreshCw, ChevronRight, HelpCircle, CheckCircle, AlertCircle, FileText, Download, Heart, Zap, Shuffle, TrendingUp, Mic, MicOff, Camera, Image as ImageIcon } from 'lucide-react';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, ReferenceLine } from 'recharts';
import { ChatMessage, PersonaConfig, MOODS, ENVIRONMENTS, ChatReport, SmartAdvice, MOOD_METADATA } from '../types';
import { generateResponses, generateNewTopics, generateChatReport, getSmartAdvice, analyzeSentimentOnly, extractTextFromImage } from '../services/gemini';

interface ChatScreenProps {
  config: PersonaConfig;
  onBack: () => void;
}

export default function ChatScreen({ config: initialConfig, onBack }: ChatScreenProps) {
  const [config, setConfig] = useState<PersonaConfig>(initialConfig);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [targetInput, setTargetInput] = useState('');
  const [userInput, setUserInput] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isGeneratingReport, setIsGeneratingReport] = useState(false);
  const [isListeningTarget, setIsListeningTarget] = useState(false);
  const [isListeningUser, setIsListeningUser] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [advice, setAdvice] = useState<SmartAdvice | null>(null);
  const [report, setReport] = useState<ChatReport | null>(null);
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isGenerating, suggestions, advice, isProcessingImage]);

  const handleImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setErrorMessage("Please upload an image file.");
      return;
    }

    setIsProcessingImage(true);
    setErrorMessage(null);

    try {
      const reader = new FileReader();
      const base64Promise = new Promise<string>((resolve) => {
        reader.onload = () => resolve(reader.result as string);
        reader.readAsDataURL(file);
      });

      const base64 = await base64Promise;
      const extractedText = await extractTextFromImage(base64);

      // Split the extracted text into individual messages
      const lines = extractedText.split('\n').filter(line => line.trim());
      
      const newChatMessages: ChatMessage[] = lines.map((line, i) => {
        const lowerLine = line.toLowerCase();
        const isUser = lowerLine.startsWith('me:') || lowerLine.startsWith('i:');
        const content = line.replace(/^(me:|i:|sender:|target:|others:)\s*/i, '').trim();
        
        return {
          id: `${Date.now()}-${i}`,
          role: isUser ? 'user' : 'assistant',
          content: content || line,
          timestamp: Date.now() + i,
        };
      });

      if (newChatMessages.length > 0) {
        setMessages(prev => [...prev, ...newChatMessages]);
      } else {
        setErrorMessage("Could not detect any messages in the image.");
      }
    } catch (error: any) {
      handleQuotaError(error);
    } finally {
      setIsProcessingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const toggleListening = (type: 'target' | 'user') => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    
    if (!SpeechRecognition) {
      alert("Your browser doesn't support speech recognition. Try Chrome or Edge.");
      return;
    }

    if ((type === 'target' && isListeningTarget) || (type === 'user' && isListeningUser)) {
      // Logic for stopping would go here if we were using a persistent recognition instance, 
      // but for simplicity with standard Web Speech API, we'll handle start specifically.
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = 'en-US';

    recognition.onstart = () => {
      if (type === 'target') setIsListeningTarget(true);
      else setIsListeningUser(true);
    };

    recognition.onresult = (event: any) => {
      const transcript = event.results[0][0].transcript;
      if (type === 'target') setTargetInput(prev => prev + (prev ? ' ' : '') + transcript);
      else setUserInput(prev => prev + (prev ? ' ' : '') + transcript);
    };

    recognition.onerror = (event: any) => {
      console.error('Speech recognition error', event.error);
      setIsListeningTarget(false);
      setIsListeningUser(false);
    };

    recognition.onend = () => {
      setIsListeningTarget(false);
      setIsListeningUser(false);
    };

    recognition.start();
  };

  const handleQuotaError = (error: any) => {
    console.error("AI Error:", error);
    if (error.message?.includes('RESOURCE_EXHAUSTED') || error.status === 'RESOURCE_EXHAUSTED') {
      setErrorMessage("AI Quota Exceeded. Please try again in 1 minute. The free tier of Gemini has speed limits.");
    } else {
      setErrorMessage("An unexpected error occurred with the AI architect. Please try again.");
    }
    
    // Clear error after 5 seconds
    setTimeout(() => setErrorMessage(null), 5000);
  };

  const handleAddTargetMessage = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    const content = targetInput.trim();
    if (!content || isGenerating) return;

    const targetMessage: ChatMessage = {
      id: Date.now().toString(),
      role: 'assistant',
      content,
      timestamp: Date.now(),
    };

    const newMessages = [...messages, targetMessage];
    setMessages(newMessages);
    setTargetInput('');
    setSuggestions([]);
    setAdvice(null);

    // Auto-analyze sentiment
    try {
      const result = await analyzeSentimentOnly(config, newMessages);
      setMessages(prev => prev.map(m => 
        m.id === targetMessage.id 
          ? { 
              ...m, 
              emotion: result.emotion, 
              sentimentScore: result.sentimentScore,
              moodAlignment: result.moodAlignment, 
              goalProgress: result.goalProgress 
            } 
          : m
      ));
    } catch (error) {
      handleQuotaError(error);
    }
  };

  const handleSmartAssist = async () => {
    if (messages.length === 0 || isGenerating) return;

    setIsGenerating(true);
    setSuggestions([]);
    setAdvice(null);
    
    try {
      const result = await getSmartAdvice(config, messages);
      setAdvice(result);
      setSuggestions(result.suggestions);
      
      // If it's a reply to a specific message, find the last target message to attach it to
      if (result.type === 'reply') {
        const lastTargetMessage = [...messages].reverse().find(m => m.role === 'assistant');
        if (lastTargetMessage) {
          setMessages(prev => prev.map(m => 
            m.id === lastTargetMessage.id 
              ? { 
                  ...m, 
                  suggestions: result.suggestions, 
                  emotion: result.emotion, 
                  sentimentScore: result.sentimentScore,
                  moodAlignment: result.moodAlignment, 
                  goalProgress: result.goalProgress 
                } 
              : m
          ));
        }
      }
    } catch (error) {
      handleQuotaError(error);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleGetTopics = async () => {
    if (isGenerating) return;
    setIsGenerating(true);
    setSuggestions([]);
    setAdvice({
      type: 'pivot',
      suggestions: [],
      reasoning: 'Generating fresh topics to advance your goal...',
      emotion: advice?.emotion || { label: 'Neutral', confidence: 0 },
      moodAlignment: currentMoodAlignment,
      goalProgress: currentGoalProgress
    });

    try {
      const topics = await generateNewTopics(config, messages, userInput);
      setSuggestions(topics);
      setAdvice(prev => prev ? { ...prev, suggestions: topics } : null);
    } catch (error) {
      handleQuotaError(error);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSendMessage = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    if (!userInput.trim()) return;

    const userMessage: ChatMessage = {
      id: Date.now().toString(),
      role: 'user',
      content: userInput.trim(),
      timestamp: Date.now(),
    };

    setMessages(prev => [...prev, userMessage]);
    setUserInput('');
    setTargetInput('');
    setSuggestions([]);
    setAdvice(null);
  };

  const selectSuggestion = (suggestion: string) => {
    setUserInput(suggestion);
    setSuggestions([]);
    setAdvice(null);
  };

  const handleEndChat = async () => {
    if (messages.length === 0 || isGeneratingReport) return;
    setIsGeneratingReport(true);
    try {
      const chatReport = await generateChatReport(config, messages);
      setReport(chatReport);
    } catch (error) {
      handleQuotaError(error);
    } finally {
      setIsGeneratingReport(false);
    }
  };

  const handleDownloadPDF = () => {
    if (!report) return;

    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    const margin = 20;
    let y = 20;

    // Header
    doc.setFontSize(22);
    doc.setTextColor(15, 23, 42); // slate-900
    doc.text('AI Conversation Report', margin, y);
    y += 10;

    doc.setFontSize(10);
    doc.setTextColor(100, 116, 139); // slate-500
    doc.text(`Generated Analysis for: ${config.context}`, margin, y);
    y += 15;

    // Success Metrics
    doc.setDrawColor(226, 232, 240); // slate-200
    doc.setFillColor(248, 250, 252); // slate-50
    doc.roundedRect(margin, y, pageWidth - (margin * 2), 25, 3, 3, 'FD');
    
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text('GOAL SUCCESS percentage', margin + 5, y + 10);
    
    doc.setFontSize(18);
    const successColor = report.successMetrics.isSuccess ? [22, 163, 74] : [180, 83, 9];
    doc.setTextColor(successColor[0], successColor[1], successColor[2]);
    doc.text(`${report.successMetrics.percentage}%`, margin + 5, y + 20);
    y += 35;

    // Sections helper
    const addSection = (title: string, content: string, color: [number, number, number] = [15, 23, 42]) => {
      doc.setFontSize(12);
      doc.setTextColor(color[0], color[1], color[2]);
      doc.text(title, margin, y);
      y += 5;
      
      doc.setFontSize(10);
      doc.setTextColor(71, 85, 105); // slate-600
      const lines = doc.splitTextToSize(content, pageWidth - (margin * 2));
      doc.text(lines, margin, y);
      y += (lines.length * 5) + 10;
    };

    addSection("Target's Mood Evolution", report.targetMoodSwing);
    addSection("Target's Overall Intent", report.targetOverallIntent);
    addSection("Your Communication Analysis", report.userOverallIntent);

    // Improvements
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text("Improvement Areas", margin, y);
    y += 8;

    report.improvements.forEach((imp, i) => {
      if (y > 260) {
        doc.addPage();
        y = 20;
      }
      doc.setFontSize(10);
      doc.setTextColor(15, 23, 42);
      doc.text(`${i + 1}. ${imp.point}`, margin, y);
      y += 5;
      doc.setTextColor(100, 116, 139);
      const reasonLines = doc.splitTextToSize(imp.reason, pageWidth - (margin * 2) - 5);
      doc.text(reasonLines, margin + 5, y);
      y += (reasonLines.length * 5) + 5;
    });

    doc.save(`AI_Conversation_Report_${Date.now()}.pdf`);
  };

  const handleDownloadFullPDF = () => {
    if (!report) return;

    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    const margin = 20;
    let y = 20;

    // Header
    doc.setFontSize(22);
    doc.setTextColor(15, 23, 42); // slate-900
    doc.text('AI Conversation Full Report', margin, y);
    y += 10;

    doc.setFontSize(10);
    doc.setTextColor(100, 116, 139); // slate-500
    doc.text(`Generated Analysis for: ${config.context}`, margin, y);
    y += 15;

    // Success Metrics
    doc.setDrawColor(226, 232, 240); // slate-200
    doc.setFillColor(248, 250, 252); // slate-50
    doc.roundedRect(margin, y, pageWidth - (margin * 2), 25, 3, 3, 'FD');
    
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text('GOAL SUCCESS percentage', margin + 5, y + 10);
    
    doc.setFontSize(18);
    const successColor = report.successMetrics.isSuccess ? [22, 163, 74] : [180, 83, 9];
    doc.setTextColor(successColor[0], successColor[1], successColor[2]);
    doc.text(`${report.successMetrics.percentage}%`, margin + 5, y + 20);
    y += 35;

    // Sections helper
    const addSection = (title: string, content: string, color: [number, number, number] = [15, 23, 42]) => {
      if (y > 260) {
        doc.addPage();
        y = 20;
      }
      doc.setFontSize(12);
      doc.setTextColor(color[0], color[1], color[2]);
      doc.text(title, margin, y);
      y += 5;
      
      doc.setFontSize(10);
      doc.setTextColor(71, 85, 105); // slate-600
      const lines = doc.splitTextToSize(content, pageWidth - (margin * 2));
      doc.text(lines, margin, y);
      y += (lines.length * 5) + 10;
    };

    addSection("Target's Mood Evolution", report.targetMoodSwing);
    addSection("Target's Overall Intent", report.targetOverallIntent);
    addSection("Your Communication Analysis", report.userOverallIntent);

    // Improvements
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text("Improvement Areas", margin, y);
    y += 8;

    report.improvements.forEach((imp, i) => {
      if (y > 260) {
        doc.addPage();
        y = 20;
      }
      doc.setFontSize(10);
      doc.setTextColor(15, 23, 42);
      doc.text(`${i + 1}. ${imp.point}`, margin, y);
      y += 5;
      doc.setTextColor(100, 116, 139);
      const reasonLines = doc.splitTextToSize(imp.reason, pageWidth - (margin * 2) - 5);
      doc.text(reasonLines, margin + 5, y);
      y += (reasonLines.length * 5) + 5;
    });

    // START NEW PAGE FOR CONVERSATION
    doc.addPage();
    y = 20;
    doc.setFontSize(16);
    doc.setTextColor(15, 23, 42);
    doc.text('Conversation Log', margin, y);
    y += 15;

    messages.forEach((msg) => {
      if (y > 260) {
        doc.addPage();
        y = 20;
      }

      const roleLabel = msg.role === 'user' ? 'YOU' : config.environment.toUpperCase();
      doc.setFontSize(9);
      doc.setTextColor(100, 116, 139);
      doc.text(roleLabel, margin, y);
      y += 5;

      doc.setFontSize(10);
      doc.setTextColor(15, 23, 42);
      const msgLines = doc.splitTextToSize(msg.content, pageWidth - (margin * 2));
      doc.text(msgLines, margin, y);
      y += (msgLines.length * 5) + 8;
    });

    doc.save(`AI_Conversation_Full_Report_${Date.now()}.pdf`);
  };

  const lastMessageWithMetrics = [...messages].reverse().find(m => m.moodAlignment !== undefined || m.goalProgress !== undefined);
  const currentMoodAlignment = lastMessageWithMetrics?.moodAlignment ?? 0;
  const currentGoalProgress = lastMessageWithMetrics?.goalProgress ?? 0;

  return (
    <div className="flex h-screen w-full bg-slate-50 overflow-hidden font-sans">
      {/* Sidebar */}
      <aside className="w-80 bg-white border-r border-slate-200 flex flex-col shrink-0 overflow-y-auto">
        <div className="p-6 border-b border-slate-100">
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <div className="p-1.5 bg-blue-600 rounded-lg">
              <MessageSquareText size={18} className="text-white" />
            </div>
            PersonaChat
          </h1>
          <p className="text-[10px] text-slate-400 mt-1 uppercase tracking-widest font-bold">AI Conversation Assistant</p>
        </div>

        <div className="p-6 space-y-8 flex-grow">
          <section>
            <div className="flex items-center justify-between mb-3">
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Your Identity</label>
              <div className="flex gap-1">
                <span className="text-[9px] font-mono bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded leading-none">{config.userProfile.gender}</span>
                {config.userProfile.age && <span className="text-[9px] font-mono bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded leading-none">Age {config.userProfile.age}</span>}
              </div>
            </div>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded text-[11px] text-slate-500 font-medium leading-relaxed italic">
              AI is currently architecting responses using {config.userProfile.gender === 'Female' ? 'feminine' : config.userProfile.gender === 'Male' ? 'masculine' : 'neutral'} perspective logic. <strong>Emotional analysis</strong> is active for target messages.
            </div>
          </section>

          <section>
            <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-3">Persona & Goal</label>
            <textarea 
              value={config.context}
              rows={4}
              onChange={(e) => setConfig({ ...config, context: e.target.value })}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all font-medium resize-none"
            />
          </section>

          <section>
            <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-3">Target Person</label>
            <select 
              value={config.environment}
              onChange={(e) => setConfig({ ...config, environment: e.target.value as any })}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all font-medium appearance-none cursor-pointer"
            >
              {ENVIRONMENTS.map(env => (
                <option key={env.value} value={env.value}>{env.value}</option>
              ))}
            </select>
          </section>

          <section>
            <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1 flex items-center gap-2">
              <TrendingUp size={10} className="text-blue-500" />
              Target Mood Swings
            </label>
            <div className="flex flex-col gap-1">
              <span className="text-[8px] font-bold text-green-500 uppercase tracking-tighter px-1">Positive</span>
              <div className="h-32 w-full bg-slate-50 border border-slate-100 rounded-lg overflow-hidden pt-2">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={messages.filter(m => m.role === 'assistant' && m.sentimentScore !== undefined).map((m, i) => ({ 
                    name: i + 1, 
                    score: m.sentimentScore,
                    emotion: m.emotion?.label 
                  }))}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                    <XAxis dataKey="name" hide />
                    <YAxis domain={[-100, 100]} hide />
                    <Tooltip 
                      contentStyle={{ fontSize: '10px', borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                      labelStyle={{ display: 'none' }}
                      formatter={(value: number, name: string, props: any) => [`${value > 0 ? '+' : ''}${value}`, props.payload.emotion || 'Mood']}
                    />
                    <ReferenceLine y={0} stroke="#cbd5e1" strokeWidth={1} />
                    <Line 
                      type="monotone" 
                      dataKey="score" 
                      stroke="#3b82f6" 
                      strokeWidth={2} 
                      dot={{ fill: '#3b82f6', r: 3 }}
                      activeDot={{ r: 5, strokeWidth: 0 }}
                      animationDuration={1000}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <span className="text-[8px] font-bold text-red-500 uppercase tracking-tighter px-1">Negative</span>
            </div>
          </section>

          <section>
            <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-3">Conversation Mood</label>
            <div className="grid grid-cols-2 gap-2">
              {MOODS.map((mood) => (
                <button
                  key={mood}
                  onClick={() => setConfig({ ...config, mood })}
                  className={`px-2 py-1.5 text-[10px] font-bold tracking-wider rounded border transition-all flex flex-col items-center gap-0.5 ${
                    config.mood === mood 
                      ? 'bg-blue-50 text-blue-700 border-blue-500' 
                      : 'bg-white text-slate-400 border-slate-200 hover:border-slate-300'
                  }`}
                  title={MOOD_METADATA[mood].description}
                >
                  <span>{MOOD_METADATA[mood].label}</span>
                </button>
              ))}
            </div>
          </section>
        </div>

        <div className="p-6 border-t border-slate-100 bg-slate-50/50">
          <button 
            onClick={onBack}
            className="w-full py-2.5 bg-slate-900 text-white text-xs font-bold rounded shadow-sm hover:bg-slate-800 transition-all flex items-center justify-center gap-2"
          >
            <RefreshCw size={14} />
            RESET SESSION
          </button>
        </div>
      </aside>

      {/* Main Chat Area */}
      <main className="flex-grow flex flex-col min-w-0 bg-slate-50">
        <header className="h-16 bg-white border-b border-slate-200 flex items-center justify-between px-8 shrink-0">
          <div className="flex items-center gap-6 flex-1 min-w-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-2.5 h-2.5 bg-green-500 rounded-full animate-pulse shadow-[0_0_8px_rgba(34,197,94,0.4)] shrink-0"></div>
              <span className="text-xs font-bold text-slate-700 truncate max-w-[150px]">Current Context: {config.context}</span>
            </div>

            <div className="flex items-center gap-8 flex-1 max-w-lg hidden lg:flex">
              {/* Mood Sync Bar */}
              <div className="flex-1 flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest leading-none">Mood Sync ({MOOD_METADATA[config.mood].label})</span>
                  <span className="text-[9px] font-mono font-bold text-emerald-600 leading-none">{currentMoodAlignment}%</span>
                </div>
                <div className="w-full h-1 bg-slate-100 rounded-full overflow-hidden border border-slate-200/50">
                  <motion.div 
                    initial={{ width: 0 }}
                    animate={{ width: `${currentMoodAlignment}%` }}
                    transition={{ type: "spring", stiffness: 50, damping: 20 }}
                    className="h-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.3)]"
                  />
                </div>
              </div>

              {/* Goal Progress Bar */}
              <div className="flex-1 flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest leading-none">Goal Target</span>
                  <span className="text-[9px] font-mono font-bold text-blue-600 leading-none">{currentGoalProgress}%</span>
                </div>
                <div className="w-full h-1 bg-slate-100 rounded-full overflow-hidden border border-slate-200/50">
                  <motion.div 
                    initial={{ width: 0 }}
                    animate={{ width: `${currentGoalProgress}%` }}
                    transition={{ type: "spring", stiffness: 50, damping: 20 }}
                    className="h-full bg-blue-600 shadow-[0_0_8px_rgba(37,99,235,0.3)]"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 ml-4 shrink-0">
            <button
              onClick={handleEndChat}
              disabled={messages.length === 0 || isGeneratingReport}
              className="px-4 py-1.5 bg-red-50 text-red-600 border border-red-100 rounded-full text-[10px] font-bold tracking-widest hover:bg-red-100 disabled:opacity-50 transition-all uppercase flex items-center gap-2"
            >
              {isGeneratingReport ? (
                <>
                  <Loader2 size={12} className="animate-spin" />
                  Analyzing...
                </>
              ) : (
                <>
                  <FileText size={12} />
                  End Thread
                </>
              )}
            </button>
          </div>
        </header>

        {/* Messages */}
        <div 
          ref={scrollRef}
          className="flex-1 overflow-y-auto p-8 space-y-6 relative"
        >
          {/* Error Message Toast */}
          <AnimatePresence>
            {errorMessage && (
              <motion.div
                initial={{ opacity: 0, y: -20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                className="fixed top-20 left-1/2 -translate-x-1/2 z-50 bg-red-600 text-white px-6 py-3 rounded-full shadow-2xl flex items-center gap-3 text-sm font-bold"
              >
                <AlertCircle size={18} />
                {errorMessage}
                <button onClick={() => setErrorMessage(null)} className="ml-2 hover:opacity-70">
                  <RefreshCw size={14} />
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {report ? (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="max-w-3xl mx-auto bg-white rounded-2xl border border-slate-200 shadow-2xl p-8 space-y-10 mb-12"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-6">
                <div>
                  <h2 className="text-2xl font-bold text-slate-900 tracking-tight">AI Conversation Report</h2>
                  <p className="text-slate-500 text-sm mt-1">Generated analysis for: {config.context}</p>
                </div>
                <div className={`flex flex-col items-end px-6 py-3 rounded-xl border ${report.successMetrics.isSuccess ? 'bg-green-50 border-green-100 text-green-700' : 'bg-amber-50 border-amber-100 text-amber-700'}`}>
                  <span className="text-[10px] font-bold uppercase tracking-widest leading-none mb-1">Goal Success</span>
                  <div className="flex items-baseline gap-1">
                    <span className="text-3xl font-black leading-none">{report.successMetrics.percentage}%</span>
                    <span className="text-xs font-bold">{report.successMetrics.isSuccess ? <CheckCircle size={14} className="inline ml-1" /> : <AlertCircle size={14} className="inline ml-1" />}</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <section className="space-y-3">
                  <div className="flex items-center gap-2 text-slate-900 font-bold text-sm">
                    <Sparkles size={16} className="text-blue-500" />
                    Target's Mood Evolution
                  </div>
                  <p className="text-slate-600 text-sm leading-relaxed bg-slate-50 p-4 rounded-xl border border-slate-100 italic">
                    "{report.targetMoodSwing}"
                  </p>
                </section>

                <section className="space-y-3">
                  <div className="flex items-center gap-2 text-slate-900 font-bold text-sm">
                    <Bot size={16} className="text-slate-500" />
                    Target's Overall Intent
                  </div>
                  <p className="text-slate-600 text-sm leading-relaxed bg-slate-50 p-4 rounded-xl border border-slate-100 italic">
                    "{report.targetOverallIntent}"
                  </p>
                </section>
              </div>

              <section className="space-y-4">
                <div className="flex items-center gap-2 text-slate-900 font-bold text-sm">
                  <Heart size={16} className="text-red-500" />
                  Your Communication Analysis
                </div>
                <div className="bg-slate-50 p-6 rounded-2xl border border-slate-100 space-y-4">
                  <div>
                    <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Your Strategy</h4>
                    <p className="text-slate-700 text-sm leading-relaxed">{report.userOverallIntent}</p>
                  </div>
                  
                  <div className="pt-4 border-t border-slate-200">
                    <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-3">Improvement Areas</h4>
                    <div className="space-y-4">
                      {report.improvements.map((imp, i) => (
                        <div key={i} className="flex gap-4 p-4 bg-white rounded-xl border border-slate-100 shadow-sm">
                          <div className="w-8 h-8 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center shrink-0 font-bold text-xs">{i + 1}</div>
                          <div>
                            <p className="text-slate-900 text-sm font-bold">{imp.point}</p>
                            <p className="text-slate-500 text-xs mt-1 leading-relaxed">{imp.reason}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </section>

              <div className="pt-6 border-t border-slate-100 flex gap-4">
                <button 
                  onClick={onBack}
                  className="flex-1 py-3 bg-slate-900 text-white text-sm font-bold rounded-xl shadow-lg hover:bg-slate-800 transition-all flex items-center justify-center gap-2"
                >
                  <RefreshCw size={16} /> NEW SESSION
                </button>
                <button 
                  onClick={handleDownloadFullPDF}
                  className="px-6 py-3 bg-white text-slate-600 border border-slate-200 text-sm font-bold rounded-xl hover:bg-slate-50 transition-all flex items-center justify-center gap-2"
                >
                  <Download size={16} /> DOWNLOAD PDF
                </button>
              </div>
            </motion.div>
          ) : (
            <>
              {messages.length === 0 && !isGenerating && (
            <div className="h-full flex flex-col items-center justify-center text-center opacity-30">
              <Bot size={48} className="text-slate-400 mb-4" />
              <p className="max-w-[280px] text-sm font-medium">
                Establish input message to generate contextual intelligence for {config.environment}.
              </p>
            </div>
          )}

          <AnimatePresence initial={false}>
            {messages.map((msg) => (
              <motion.div
                key={msg.id}
                initial={{ opacity: 0, y: 10, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-1 mx-1 flex items-center gap-2">
                  {msg.role === 'user' ? 'Your Response' : `${config.environment}'s Message`}
                  {msg.role === 'assistant' && msg.emotion && (
                    <motion.span 
                      initial={{ opacity: 0, x: -5 }}
                      animate={{ opacity: 1, x: 0 }}
                      className="bg-blue-100 text-blue-600 px-2 py-0.5 rounded-full lowercase flex items-center gap-1"
                    >
                      <Sparkles size={8} /> {msg.emotion.label} {msg.emotion.confidence}%
                    </motion.span>
                  )}
                </span>
                <div 
                  className={`px-4 py-3 max-w-md text-sm leading-relaxed ${
                    msg.role === 'user' ? 'chat-bubble-user' : 'chat-bubble-persona'
                  }`}
                >
                  {msg.content}
                </div>
              </motion.div>
            ))}
          </AnimatePresence>

              {isGenerating && (
                <motion.div 
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="flex items-center gap-2 text-blue-500 text-[10px] font-bold uppercase tracking-widest"
                >
                  <Loader2 size={12} className="animate-spin" />
                  <span>Architecting Responses...</span>
                </motion.div>
              )}

              {isProcessingImage && (
                <motion.div 
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="flex items-center gap-2 text-violet-500 text-[10px] font-bold uppercase tracking-widest"
                >
                  <Loader2 size={12} className="animate-spin" />
                  <span>Transcribing Conversation Image...</span>
                </motion.div>
              )}
            </>
          )}

          <div className="h-4" />
        </div>

        {/* Suggestions & Reasoning */}
        {!report && (
          <section className="bg-white border-t border-slate-200 p-6 flex flex-col gap-6 shrink-0">
            <AnimatePresence>
              {suggestions.length > 0 && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className={`p-1 rounded ${advice?.type === 'reply' ? 'bg-blue-100 text-blue-600' : 'bg-amber-100 text-amber-600'}`}>
                        {advice?.type === 'reply' ? <Zap size={10} /> : <Shuffle size={10} />}
                      </div>
                      <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">
                        {advice?.type === 'reply' ? 'Reply Suggestions' : 'Strategic Pivot'}
                      </span>
                    </div>
                    {advice?.reasoning && (
                      <span className="text-[10px] text-slate-400 font-medium italic">
                        {advice.reasoning}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {suggestions.map((option, idx) => (
                      <motion.div
                        key={idx}
                        onClick={() => selectSuggestion(option)}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: idx * 0.05 }}
                        className={`suggestion-card group ${advice?.type === 'pivot' ? 'hover:border-amber-500 hover:bg-amber-50' : ''}`}
                      >
                        <p className="text-xs text-slate-700 leading-relaxed font-medium italic">
                          {option}
                        </p>
                        <div className="mt-2 flex justify-end">
                          <ChevronRight size={12} className={`text-slate-300 group-hover:${advice?.type === 'reply' ? 'text-blue-500' : 'text-amber-500'}`} />
                        </div>
                      </motion.div>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="flex flex-col gap-4">
              {/* Image Upload Hidden Input */}
              <input 
                type="file"
                ref={fileInputRef}
                onChange={handleImageUpload}
                accept="image/*"
                className="hidden"
              />

              {/* Target Person's Message Input */}
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isProcessingImage || isGenerating}
                  className={`p-2.5 rounded-lg transition-all active:scale-95 disabled:opacity-50 group relative shrink-0 border border-violet-100 shadow-sm ${isProcessingImage ? 'bg-violet-100 text-violet-600' : 'bg-slate-100 text-slate-400 hover:text-violet-600 hover:bg-violet-50 hover:border-violet-200'}`}
                  title="Upload conversation screenshot"
                >
                  <Camera size={18} className={isProcessingImage ? 'animate-pulse' : ''} />
                  <span className="absolute -top-10 left-1/2 -translate-x-1/2 bg-slate-900 text-white text-[10px] px-2 py-1 rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none uppercase font-bold tracking-widest z-10 shadow-lg flex items-center gap-1.5">
                    {isProcessingImage ? 'Reading...' : 'Upload Image'}
                  </span>
                </button>
                <form onSubmit={handleAddTargetMessage} className="relative flex items-center flex-1">
                  <input
                    type="text"
                    placeholder={`Add ${config.environment}'s message...`}
                    className="w-full pl-5 pr-40 py-2.5 bg-slate-50 border border-slate-200 rounded-full text-sm focus:ring-2 focus:ring-blue-500 outline-none placeholder:text-slate-400 transition-all font-medium"
                    value={targetInput}
                    onChange={(e) => setTargetInput(e.target.value)}
                    disabled={isGenerating}
                  />
                  <div className="absolute right-1 flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => toggleListening('target')}
                      className={`p-1.5 rounded-full transition-all ${isListeningTarget ? 'bg-red-100 text-red-600 animate-pulse' : 'text-slate-400 hover:text-slate-600 hover:bg-slate-100'}`}
                      title="Dictate message"
                    >
                      {isListeningTarget ? <MicOff size={16} /> : <Mic size={16} />}
                    </button>
                    <button
                      type="submit"
                      disabled={!targetInput.trim() || isGenerating}
                      className="px-4 py-1.5 bg-slate-900 text-white rounded-full text-[10px] font-bold tracking-widest hover:bg-slate-800 disabled:bg-slate-200 transition-all uppercase"
                    >
                      Add
                    </button>
                  </div>
                </form>
              </div>

              {/* User's Response Input */}
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleSmartAssist}
                  disabled={isGenerating || messages.length === 0}
                  className={`p-3 rounded-full transition-all active:scale-95 disabled:opacity-50 group relative shrink-0 border border-violet-100 shadow-sm ${isGenerating && advice?.type === 'reply' ? 'bg-violet-100 text-violet-600' : 'bg-violet-50 text-violet-600 hover:bg-violet-100'}`}
                  title="Smart Assist: Decide best move"
                >
                  <Sparkles size={20} className={isGenerating && advice?.type === 'reply' ? 'animate-pulse' : ''} />
                  <span className="absolute -top-10 left-1/2 -translate-x-1/2 bg-violet-600 text-white text-[10px] px-2 py-1 rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none uppercase font-bold tracking-widest z-10 shadow-lg flex items-center gap-1.5 whitespace-nowrap">
                    {isGenerating && advice?.type === 'reply' ? 'Analyzing...' : 'Smart Reply'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleGetTopics}
                  disabled={isGenerating}
                  className={`p-3 rounded-full transition-all active:scale-95 disabled:opacity-50 group relative shrink-0 border border-amber-100 shadow-sm ${isGenerating && advice?.type === 'pivot' ? 'bg-amber-100 text-amber-600' : 'bg-amber-50 text-amber-600 hover:bg-amber-100'}`}
                  title="New Topic: Advance your goal"
                >
                  <MessageSquareText size={20} className={isGenerating && advice?.type === 'pivot' ? 'animate-pulse' : ''} />
                  <span className="absolute -top-10 left-1/2 -translate-x-1/2 bg-amber-600 text-white text-[10px] px-2 py-1 rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none uppercase font-bold tracking-widest z-10 shadow-lg flex items-center gap-1.5 whitespace-nowrap">
                    {isGenerating && advice?.type === 'pivot' ? 'Thinking...' : 'New Topic'}
                  </span>
                </button>
                
                <form onSubmit={handleSendMessage} className="relative flex items-center flex-1">
                  <input
                    type="text"
                    placeholder="Your response... (Select an idea above or type manually)"
                    className="w-full pl-5 pr-44 py-3 bg-blue-50/30 border border-blue-100 rounded-full text-sm focus:ring-2 focus:ring-blue-500 outline-none placeholder:text-slate-400 transition-all font-medium"
                    value={userInput}
                    onChange={(e) => setUserInput(e.target.value)}
                    disabled={isGenerating}
                  />
                  <div className="absolute right-1.5 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => toggleListening('user')}
                      className={`p-2 rounded-full transition-all ${isListeningUser ? 'bg-red-100 text-red-600 animate-pulse' : 'text-slate-400 hover:text-slate-600 hover:bg-slate-100'}`}
                      title="Dictate response"
                    >
                      {isListeningUser ? <MicOff size={18} /> : <Mic size={18} />}
                    </button>
                    <button
                      type="submit"
                      disabled={!userInput.trim() || isGenerating}
                      className="px-6 py-2 bg-blue-600 text-white rounded-full text-xs font-bold shadow-md shadow-blue-200 hover:bg-blue-700 disabled:bg-slate-200 disabled:shadow-none transition-all active:scale-95 flex items-center gap-2"
                    >
                      <Send size={14} />
                      SEND
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
