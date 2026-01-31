import React, { useState, useEffect, useRef, useCallback } from 'react';
import { 
  AppStep, 
  AppState, 
  Question, 
  AnswerFeedback, 
  CandidateProfile,
  InterviewRound,
  InputMode
} from './types';
import { 
  analyzeResume, 
  generateQuestions, 
  generateQuestionsFromTopic,
  formatCustomQuestions,
  evaluateAnswer, 
  generateFinalReport 
} from './services/geminiService';
import { Button, Card, Badge, ProgressBar, Spinner } from './components/UIComponents';
import { Mic, Send, FileText, AlertTriangle, CheckCircle, Clock, Volume2, Upload, Star, Zap, Activity, MessageSquare, Video, VideoOff, Eye, User, MicOff, Home, Briefcase, Gauge, FileType, Layers, PenTool, Power } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, Radar } from 'recharts';

// --- Constants ---
const InitialState: AppState = {
  step: AppStep.WELCOME,
  inputMode: InputMode.RESUME,
  resumeText: '',
  customJobRole: '',
  customQuestionsText: '',
  profile: null,
  questions: [],
  currentQuestionIndex: 0,
  rounds: [],
  finalFeedback: null,
  isProcessing: false,
  error: null
};

const SPEECH_THRESHOLD = 15; 

// Palette:
// Tomato: #f06543
// Platinum: #e8e9eb
// Soft Linen: #e0dfd5
// Gunmetal: #313638
// Sandy Brown: #f09d51

export default function App() {
  const [state, setState] = useState<AppState>(InitialState);
  
  // Media State
  const [isRecording, setIsRecording] = useState(false);
  const [timer, setTimer] = useState(0);
  const [noiseLevel, setNoiseLevel] = useState(0);
  const [isNoisy, setIsNoisy] = useState(false);

  // Refs
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  
  // Audio Refs
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordedMimeTypeRef = useRef<string>("audio/webm");
  
  const hasSpokenRef = useRef<boolean>(false);
  const framesRef = useRef<string[]>([]);
  const frameIntervalRef = useRef<any>(null);
  const timerRef = useRef<number | null>(null);
  const animationFrameRef = useRef<number | null>(null);

  // --- Effects ---

  useEffect(() => {
    if (state.step === AppStep.INTERVIEW_ACTIVE && isRecording) {
      timerRef.current = window.setInterval(() => {
        setTimer(t => t + 1);
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [state.step, isRecording]);

  useEffect(() => {
    if (state.step === AppStep.INTERVIEW_ACTIVE && streamRef.current && videoRef.current) {
        const video = videoRef.current;
        if (video.srcObject !== streamRef.current) {
            video.srcObject = streamRef.current;
            video.muted = true;
            video.play().catch(e => console.error("Video play failed:", e));
        }
    }
  }, [state.step]);

  useEffect(() => {
    return () => {
      stopMediaTracks();
      if (audioContextRef.current) audioContextRef.current.close();
      if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
      if (frameIntervalRef.current) clearInterval(frameIntervalRef.current);
    };
  }, []);

  // --- Helpers ---

  const parseError = (err: any): string => {
    if (typeof err === 'string') return err;
    if (err?.message) {
        if (err.message.includes("API key not valid") || err.message.includes("API_KEY_INVALID")) {
            return "Invalid API Key. Please configure the API_KEY using Netlify Snippet Injection (see deployment docs).";
        }
        return err.message;
    }
    return "An unknown error occurred.";
  };

  // --- Handlers ---

  const resetApp = () => {
    stopMediaTracks();
    if (audioContextRef.current) audioContextRef.current.close();
    setState(InitialState);
  };

  const stopMediaTracks = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
    }
  };

  const initCameraAndAudio = async () => {
    try {
      if (streamRef.current && streamRef.current.active) {
         if (videoRef.current) {
             videoRef.current.srcObject = streamRef.current;
             videoRef.current.play().catch(console.error);
         }
         if (audioContextRef.current?.state === 'suspended') {
            audioContextRef.current.resume();
         }
         return;
      }

      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      streamRef.current = stream;
      
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.muted = true;
        videoRef.current.onloadedmetadata = () => {
          videoRef.current?.play().catch(e => console.error("Video play failed:", e));
        };
      }

      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      const source = audioCtx.createMediaStreamSource(stream);
      source.connect(analyser);

      audioContextRef.current = audioCtx;
      analyserRef.current = analyser;
      sourceRef.current = source;

      const bufferLength = analyser.frequencyBinCount;
      const dataArray = new Uint8Array(bufferLength);

      const checkNoiseAndDraw = () => {
        analyser.getByteFrequencyData(dataArray);
        
        let sum = 0;
        for (let i = 0; i < bufferLength; i++) {
          sum += dataArray[i];
        }
        const average = sum / bufferLength;
        const normalized = Math.min(100, Math.round(average)); 
        
        if (normalized > SPEECH_THRESHOLD) {
            hasSpokenRef.current = true;
        }

        setNoiseLevel(normalized);
        setIsNoisy(normalized > 40); 

        const canvas = canvasRef.current;
        if (canvas) {
          const ctx = canvas.getContext('2d');
          if (ctx) {
             const WIDTH = canvas.width;
             const HEIGHT = canvas.height;
             
             ctx.clearRect(0, 0, WIDTH, HEIGHT);

             if (average > 5) {
                const barWidth = (WIDTH / bufferLength) * 2.5;
                let barHeight;
                let x = 0;

                for (let i = 0; i < bufferLength; i++) {
                  barHeight = (dataArray[i] / 255) * HEIGHT; 
                  // Sandy Brown for waveform
                  const r = 240;
                  const g = 157;
                  const b = 81;
                  
                  ctx.fillStyle = `rgba(${r},${g},${b}, 0.8)`;
                  ctx.fillRect(x, HEIGHT - barHeight, barWidth, barHeight);
                  x += barWidth + 1;
                }
             }
          }
        }
        animationFrameRef.current = requestAnimationFrame(checkNoiseAndDraw);
      };
      
      checkNoiseAndDraw();

    } catch (err) {
      console.error("Camera/Audio access denied:", err);
      setState(s => ({ ...s, error: "Camera & Mic access required." }));
    }
  };

  const captureFrame = () => {
    if (videoRef.current && videoRef.current.videoWidth > 0 && videoRef.current.videoHeight > 0) {
      const canvas = document.createElement('canvas');
      canvas.width = videoRef.current.videoWidth;
      canvas.height = videoRef.current.videoHeight;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(videoRef.current, 0, 0);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.6);
        if (dataUrl && dataUrl.length > 100) {
            const base64 = dataUrl.split(',')[1];
            framesRef.current.push(base64);
        }
      }
    }
  };

  const getSupportedMimeType = () => {
    const types = ['audio/webm', 'audio/mp4', 'audio/ogg', 'audio/wav'];
    for (const type of types) {
        if (MediaRecorder.isTypeSupported(type)) {
            return type;
        }
    }
    return ''; 
  };

  const handleStartRecording = async () => {
    if (!streamRef.current) await initCameraAndAudio();
    if (!streamRef.current) return;
    
    if (audioContextRef.current?.state === 'suspended') {
      await audioContextRef.current.resume();
    }

    setIsRecording(true);
    setTimer(0);
    hasSpokenRef.current = false;
    audioChunksRef.current = [];
    framesRef.current = [];
    captureFrame();

    const audioStream = new MediaStream(streamRef.current.getAudioTracks());
    const mimeType = getSupportedMimeType();
    recordedMimeTypeRef.current = mimeType || "audio/webm";
    const options = mimeType ? { mimeType } : undefined;
    
    try {
        const mediaRecorder = new MediaRecorder(audioStream, options);
        mediaRecorderRef.current = mediaRecorder;
        mediaRecorder.ondataavailable = (e) => {
          if (e.data.size > 0) audioChunksRef.current.push(e.data);
        };
        mediaRecorder.start();
        frameIntervalRef.current = setInterval(() => {
          captureFrame();
        }, 2000);
    } catch (e: any) {
        console.error("MediaRecorder start error:", e);
        setState(s => ({ ...s, error: "Failed to start audio recording. Browser compatibility issue." }));
        setIsRecording(false);
    }
  };

  const handleStopRecordingAndSubmit = () => {
    if (mediaRecorderRef.current && isRecording) {
      if (frameIntervalRef.current) clearInterval(frameIntervalRef.current);
      captureFrame();
      mediaRecorderRef.current.onstop = async () => {
        setIsRecording(false);
        const mimeType = recordedMimeTypeRef.current;
        const audioBlob = new Blob(audioChunksRef.current, { type: mimeType });
        const noiseStatus = isNoisy ? "High Background Noise Detected" : "Normal";
        await processAndSubmit(audioBlob, framesRef.current, noiseStatus, mimeType);
      };
      mediaRecorderRef.current.stop();
    }
  };

  const blobToBase64 = (blob: Blob): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const base64String = reader.result as string;
        const base64Data = base64String.split(',')[1];
        resolve(base64Data);
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  };

  const processAndSubmit = async (audioBlob: Blob, allFrames: string[], noiseStatus: string, mimeType: string) => {
    setState(s => ({ ...s, isProcessing: true }));
    const currentQ = state.questions[state.currentQuestionIndex];
    const duration = timer;

    if (!hasSpokenRef.current) {
        const silenceFeedback: AnswerFeedback = {
            score: 0,
            summary: "No speech detected. It seems your microphone didn't pick up any clear audio.",
            mistakes: ["No audible answer provided", "Microphone input level too low"],
            improvements: ["Check your microphone settings", "Speak louder and clearer", "Ensure microphone permission is granted"],
            clarityScore: 0,
            concisenessScore: 0,
            starAdherenceScore: 0,
            confidenceScore: 0,
            eyeContactScore: 0,
            bodyLanguageScore: 0,
            toneScore: 0,
            speakingPace: 'Optimal',
            durationSeconds: duration
        };

        const newRound: InterviewRound = {
            question: currentQ,
            feedback: silenceFeedback
        };

        setState(s => ({
            ...s,
            rounds: [...s.rounds, newRound],
            isProcessing: false,
            step: AppStep.INTERVIEW_FEEDBACK
        }));
        return; 
    }

    let selectedFrames: string[] = [];
    const len = allFrames.length;
    if (len <= 5) {
        selectedFrames = allFrames;
    } else {
        selectedFrames = [
            allFrames[Math.floor(len * 0.1)],
            allFrames[Math.floor(len * 0.3)],
            allFrames[Math.floor(len * 0.5)],
            allFrames[Math.floor(len * 0.7)],
            allFrames[Math.floor(len * 0.9)]
        ].filter(f => !!f);
    }
    
    try {
      const audioBase64 = await blobToBase64(audioBlob);
      const aiFeedback = await evaluateAnswer(currentQ, audioBase64, selectedFrames, noiseStatus, mimeType);
      
      const fullFeedback: AnswerFeedback = {
        ...aiFeedback,
        durationSeconds: duration,
      };

      const newRound: InterviewRound = {
        question: currentQ,
        feedback: fullFeedback
      };

      setState(s => ({
        ...s,
        rounds: [...s.rounds, newRound],
        isProcessing: false,
        step: AppStep.INTERVIEW_FEEDBACK
      }));

    } catch (err: any) {
      console.error(err);
      setState(s => ({ ...s, isProcessing: false, error: parseError(err) }));
    }
  };

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setState(s => ({ ...s, isProcessing: true, error: null }));

    try {
      let text = '';
      if (file.type === 'application/pdf') {
        // @ts-ignore
        const pdfjsLib = await import('pdfjs-dist');
        const pdfjs = pdfjsLib.default || pdfjsLib;
        if (pdfjs.GlobalWorkerOptions) {
          pdfjs.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        }
        const arrayBuffer = await file.arrayBuffer();
        const loadingTask = pdfjs.getDocument({ data: arrayBuffer });
        const pdf = await loadingTask.promise;
        let fullText = '';
        for (let i = 1; i <= pdf.numPages; i++) {
          const page = await pdf.getPage(i);
          const textContent = await page.getTextContent();
          const pageText = textContent.items.map((item: any) => item.str).join(' ');
          fullText += pageText + '\n';
        }
        text = fullText;
      } else if (file.type === 'text/plain' || file.name.endsWith('.txt') || file.name.endsWith('.md')) {
        text = await file.text();
      } else {
        throw new Error("Unsupported file type.");
      }
      if (!text.trim()) throw new Error("Could not extract text.");
      setState(s => ({ ...s, resumeText: text, isProcessing: false }));
    } catch (err: any) {
      setState(s => ({ ...s, isProcessing: false, error: parseError(err) }));
    } finally {
       event.target.value = '';
    }
  };

  const handleSubmitInput = async () => {
    setState(s => ({ ...s, isProcessing: true, step: AppStep.ANALYZING, error: null }));
    try {
        let profile: CandidateProfile = { jobRole: "Candidate", topSkills: [], summary: "User provided input." };
        let questions: Question[] = [];

        if (state.inputMode === InputMode.RESUME) {
            if (!state.resumeText.trim()) throw new Error("Resume text is empty.");
            profile = await analyzeResume(state.resumeText);
            if (state.customJobRole?.trim()) profile.jobRole = state.customJobRole.trim();
            questions = await generateQuestions(state.resumeText, profile.jobRole);

        } else if (state.inputMode === InputMode.TOPIC) {
            if (!state.customJobRole.trim()) throw new Error("Please enter a Job Role or Topic.");
            profile.jobRole = state.customJobRole;
            profile.summary = `Interview focus: ${state.customJobRole}`;
            questions = await generateQuestionsFromTopic(state.customJobRole);

        } else if (state.inputMode === InputMode.CUSTOM_QUESTIONS) {
            if (!state.customQuestionsText.trim()) throw new Error("Please paste your questions.");
            questions = await formatCustomQuestions(state.customQuestionsText);
            profile.jobRole = "Custom Interview";
            profile.summary = "User provided custom questions.";
        }
        setState(s => ({ ...s, profile, questions, isProcessing: false, step: AppStep.INTERVIEW_READY }));
    } catch (err: any) {
        setState(s => ({ ...s, isProcessing: false, error: parseError(err), step: AppStep.INPUT_MODE_SELECTION }));
    }
  };

  const startInterview = async () => {
    await initCameraAndAudio();
    setState(s => ({ ...s, step: AppStep.INTERVIEW_ACTIVE, currentQuestionIndex: 0, rounds: [] }));
    setTimer(0);
  };

  const nextQuestion = async () => {
    const nextIdx = state.currentQuestionIndex + 1;
    if (nextIdx < state.questions.length) {
      setState(s => ({ ...s, step: AppStep.INTERVIEW_ACTIVE, currentQuestionIndex: nextIdx, isProcessing: false }));
      setTimer(0);
      initCameraAndAudio();
    } else {
      stopMediaTracks();
      if (audioContextRef.current) audioContextRef.current.close();
      setState(s => ({ ...s, step: AppStep.FINAL_ANALYSIS, isProcessing: true }));
      try {
        if (!state.profile) throw new Error("No profile");
        const finalReport = await generateFinalReport(state.profile, state.rounds);
        setState(s => ({ ...s, finalFeedback: finalReport, step: AppStep.REPORT, isProcessing: false }));
      } catch (err: any) {
        setState(s => ({ ...s, isProcessing: false, error: parseError(err) }));
      }
    }
  };

  // --- Render Functions ---

  const renderWelcome = () => (
    <div className="flex flex-col items-center justify-center min-h-[70vh] text-center space-y-10">
      {/* 3D App Icon / Badge */}
      <div className="relative">
        <div className="w-24 h-24 bg-gradient-to-br from-[#1a1c1e] to-[#313638] rounded-3xl shadow-[0_15px_30px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.1)] flex items-center justify-center border-t border-[#4a5054] border-b border-black">
          <div className="w-20 h-20 bg-gradient-to-b from-[#f06543] to-[#c04523] rounded-2xl flex items-center justify-center shadow-[inset_0_2px_5px_rgba(0,0,0,0.4)]">
             <Video className="w-10 h-10 text-[#e8e9eb] drop-shadow-md" />
          </div>
        </div>
      </div>
      
      <div className="space-y-4">
        <h1 className="text-6xl font-black text-transparent bg-clip-text bg-gradient-to-b from-[#e8e9eb] to-[#b0b0b5] drop-shadow-lg tracking-tight uppercase">
          MockMate
        </h1>
        <p className="text-xl text-[#e0dfd5] max-w-2xl mx-auto font-mono tracking-wide">
          // TACTICAL INTERVIEW PREPARATION UNIT <br/>
          <span className="text-[#f09d51] text-sm">v2.0.4 [STABLE]</span>
        </p>
      </div>

      <div className="p-1 bg-[#25292b] rounded-xl shadow-[inset_0_2px_5px_rgba(0,0,0,0.8)]">
        <Button onClick={() => setState(s => ({ ...s, step: AppStep.INPUT_MODE_SELECTION }))} className="px-12 py-5 text-xl tracking-widest shadow-lg" variant="primary">
          INITIALIZE SYSTEM
        </Button>
      </div>
    </div>
  );

  const renderInputSelection = () => (
    <div className="max-w-4xl mx-auto w-full space-y-8">
      <Card title="Configuration Mode" className="min-h-[500px]">
        <div className="flex flex-col md:flex-row gap-6 h-full">
           {/* Sidebar Controls */}
           <div className="md:w-1/4 flex flex-col gap-4">
              <div className="text-xs text-[#e0dfd5] font-bold uppercase tracking-widest mb-1 pl-1">Input Source</div>
              {[
                { mode: InputMode.RESUME, label: 'Resume File', icon: FileType },
                { mode: InputMode.TOPIC, label: 'Job Topic', icon: Layers },
                { mode: InputMode.CUSTOM_QUESTIONS, label: 'Manual Entry', icon: PenTool },
              ].map((item) => (
                <button
                   key={item.mode}
                   onClick={() => setState(s => ({ ...s, inputMode: item.mode }))}
                   className={`
                      flex items-center gap-3 px-4 py-3 rounded-lg font-bold text-sm transition-all
                      ${state.inputMode === item.mode 
                        ? 'bg-gradient-to-b from-[#f09d51] to-[#d07d31] text-[#313638] shadow-[0_2px_4px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.2)] border-t border-[#ffbd71] border-b border-[#905010] translate-y-[1px]' 
                        : 'bg-[#3d4346] text-[#e0dfd5] hover:text-[#e8e9eb] hover:bg-[#4a5054] shadow-[0_4px_0_#1a1c1e] border-t border-[#5c6368] active:translate-y-[2px] active:shadow-none'
                      }
                   `}
                >
                  <item.icon className="w-4 h-4" />
                  {item.label}
                </button>
              ))}
           </div>

           {/* Main Input Area (Recessed Screen) */}
           <div className="flex-1 bg-[#1a1c1e] rounded-lg shadow-[inset_0_2px_10px_rgba(0,0,0,0.7)] border-b border-[#4a5054] p-6 relative overflow-hidden">
              {/* Scanline Effect */}
              <div className="absolute inset-0 bg-[linear-gradient(rgba(18,16,16,0)_50%,rgba(0,0,0,0.1)_50%),linear-gradient(90deg,rgba(255,0,0,0.03),rgba(0,255,0,0.01),rgba(0,0,255,0.03))] z-0 bg-[length:100%_2px,3px_100%] pointer-events-none"></div>

              <div className="relative z-10 h-full flex flex-col">
                {state.inputMode === InputMode.RESUME && (
                  <div className="space-y-6 animate-in fade-in duration-300">
                     <label className="flex flex-col items-center justify-center w-full h-40 border-2 border-[#3d4346] border-dashed rounded-xl cursor-pointer bg-[#25292b]/30 hover:bg-[#25292b]/50 hover:border-[#f09d51]/50 transition-all group">
                        <Upload className="w-10 h-10 mb-3 text-[#5c6368] group-hover:text-[#f09d51] drop-shadow-lg" />
                        <p className="text-sm text-[#e0dfd5] group-hover:text-[#e8e9eb] font-mono">UPLOAD_FILE.PDF</p>
                        <input type="file" className="hidden" accept=".pdf,.txt,.md" onChange={handleFileUpload} disabled={state.isProcessing} />
                     </label>
                     <div className="space-y-2">
                        <div className="text-xs text-[#5c6368] uppercase font-bold">Or paste raw data</div>
                        <textarea 
                            className="w-full h-32 bg-[#121315] border border-[#25292b] rounded-lg p-3 text-[#e8e9eb] font-mono text-sm focus:border-[#f09d51] focus:ring-1 focus:ring-[#f09d51] outline-none shadow-inner resize-none"
                            placeholder="// Paste text here..."
                            value={state.resumeText}
                            onChange={(e) => setState(s => ({...s, resumeText: e.target.value}))}
                        />
                     </div>
                     <div className="space-y-2">
                        <div className="text-xs text-[#5c6368] uppercase font-bold">Target Role Override</div>
                        <input 
                            type="text"
                            placeholder="e.g. SENIOR_ENGINEER"
                            value={state.customJobRole || ''}
                            onChange={(e) => setState(s => ({...s, customJobRole: e.target.value}))}
                            className="w-full bg-[#121315] border border-[#25292b] rounded-lg py-2 px-3 text-[#e8e9eb] font-mono text-sm focus:border-[#f09d51] focus:ring-1 focus:ring-[#f09d51] outline-none shadow-inner"
                        />
                     </div>
                  </div>
                )}

                {state.inputMode === InputMode.TOPIC && (
                  <div className="space-y-8 animate-in fade-in duration-300">
                    <div className="space-y-2">
                        <div className="text-xs text-[#f09d51] uppercase font-bold tracking-widest">Target Parameter</div>
                        <input 
                            type="text"
                            placeholder="ENTER TOPIC OR ROLE..."
                            value={state.customJobRole || ''}
                            onChange={(e) => setState(s => ({...s, customJobRole: e.target.value}))}
                            className="w-full bg-[#121315] border border-[#25292b] rounded-lg py-4 px-4 text-xl text-[#e8e9eb] font-mono focus:border-[#f09d51] focus:ring-1 focus:ring-[#f09d51] outline-none shadow-inner uppercase"
                            autoFocus
                        />
                    </div>
                    <div>
                        <div className="text-xs text-[#5c6368] uppercase font-bold mb-3">Presets</div>
                        <div className="flex flex-wrap gap-3">
                            {["Software Engineer", "Product Manager", "Data Scientist", "Sales Lead"].map(role => (
                                <button 
                                    key={role}
                                    onClick={() => setState(s => ({...s, customJobRole: role}))}
                                    className="px-3 py-1 bg-[#25292b] hover:bg-[#313638] rounded text-xs font-bold text-[#e0dfd5] border border-[#3d4346] shadow-sm uppercase"
                                >
                                    {role}
                                </button>
                            ))}
                        </div>
                    </div>
                  </div>
                )}

                {state.inputMode === InputMode.CUSTOM_QUESTIONS && (
                    <div className="h-full flex flex-col space-y-2 animate-in fade-in duration-300">
                        <div className="text-xs text-[#5c6368] uppercase font-bold">Manual Question Sequence</div>
                        <textarea 
                            className="flex-1 w-full bg-[#121315] border border-[#25292b] rounded-lg p-4 text-[#e8e9eb] font-mono text-sm focus:border-[#f09d51] focus:ring-1 focus:ring-[#f09d51] outline-none shadow-inner resize-none"
                            placeholder={`1. QUESTION_ONE\n2. QUESTION_TWO...`}
                            value={state.customQuestionsText}
                            onChange={(e) => setState(s => ({...s, customQuestionsText: e.target.value}))}
                        />
                    </div>
                )}
              </div>
           </div>
        </div>
      </Card>

      <div className="flex justify-end pt-4">
        <div className="bg-[#1a1c1e] p-1.5 rounded-xl shadow-[inset_0_2px_5px_rgba(0,0,0,0.8)] inline-block">
            <Button 
            onClick={handleSubmitInput} 
            disabled={
                state.isProcessing || 
                (state.inputMode === InputMode.RESUME && !state.resumeText.trim()) ||
                (state.inputMode === InputMode.TOPIC && !state.customJobRole.trim()) ||
                (state.inputMode === InputMode.CUSTOM_QUESTIONS && !state.customQuestionsText.trim())
            }
            className="w-full md:w-auto px-10 py-3 text-lg"
            variant="success"
            >
            {state.isProcessing ? <><Spinner /> <span className="ml-3">PROCESSING...</span></> : 'INITIATE SEQUENCE'}
            </Button>
        </div>
      </div>
      {state.error && <p className="text-red-400 font-mono text-center mt-4 border border-red-900/50 bg-red-900/10 p-2 rounded">{state.error}</p>}
    </div>
  );

  const renderInterviewReady = () => (
    <div className="max-w-2xl mx-auto w-full space-y-8">
      <Card title="Mission Briefing" className="border-t-4 border-t-[#f06543]">
        <div className="space-y-6">
          <div className="flex flex-col gap-2 border-b border-white/5 pb-4">
              <h2 className="text-3xl font-black text-[#e8e9eb] tracking-tighter uppercase">{state.profile?.jobRole}</h2>
              <p className="text-[#e0dfd5] font-mono text-sm leading-relaxed">{state.profile?.summary}</p>
          </div>
          
          <div className="bg-[#1a1c1e] p-4 rounded-lg shadow-inner border border-white/5">
            <div className="flex justify-between items-center mb-4">
                <h4 className="text-xs font-bold text-[#5c6368] uppercase tracking-widest">Question Sequence</h4>
                <div className="flex gap-1">
                    <div className="w-1.5 h-1.5 rounded-full bg-[#f09d51] animate-pulse"></div>
                    <div className="w-1.5 h-1.5 rounded-full bg-[#f09d51] opacity-50"></div>
                    <div className="w-1.5 h-1.5 rounded-full bg-[#f09d51] opacity-20"></div>
                </div>
            </div>
            <ul className="space-y-3 font-mono text-sm">
              {state.questions.map((q, i) => (
                <li key={q.id} className="flex items-start text-[#e0dfd5] group hover:bg-white/5 p-1 rounded transition-colors">
                  <span className="text-[#f06543] mr-3 font-bold">{String(i + 1).padStart(2, '0')}.</span>
                  <span className="flex-1 opacity-80 group-hover:opacity-100">{q.text}</span>
                  <span className="text-[10px] uppercase border border-[#5c6368] px-1 rounded text-[#5c6368] ml-2">{q.type.substring(0,4)}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Card>
      <div className="flex justify-center">
        <div className="bg-[#1a1c1e] p-1.5 rounded-xl shadow-[inset_0_2px_5px_rgba(0,0,0,0.8)]">
            <Button onClick={startInterview} variant="success" className="px-12 py-4 text-lg">
            ENGAGE CAMERA SYSTEM
            </Button>
        </div>
      </div>
    </div>
  );

  const renderActiveQuestion = () => {
    const question = state.questions[state.currentQuestionIndex];
    return (
      <div className="max-w-7xl mx-auto w-full grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
        {/* Left: Monitor Display */}
        <div className="relative">
             {/* Physical Monitor Bezel */}
             <div className="bg-[#25292b] p-3 rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(255,255,255,0.1)] border-t border-[#4a5054] border-b-4 border-black">
                 <div className="bg-black rounded-lg overflow-hidden relative aspect-video shadow-[inset_0_0_20px_rgba(0,0,0,1)] ring-1 ring-white/10">
                    <video 
                        ref={videoRef} 
                        autoPlay 
                        playsInline 
                        muted 
                        className="w-full h-full object-cover transform scale-x-[-1] opacity-90" 
                    />
                    
                    {/* HUD Elements */}
                    <div className="absolute top-4 right-4 z-20 font-mono text-[#f06543] text-shadow animate-pulse flex items-center gap-2">
                         {isRecording && <div className="w-3 h-3 bg-[#f06543] rounded-full shadow-[0_0_10px_#f06543]"></div>}
                         <span>{isRecording ? "REC" : "STBY"}</span>
                         <span className="text-[#e8e9eb]">{Math.floor(timer / 60)}:{(timer % 60).toString().padStart(2, '0')}</span>
                    </div>

                    <div className="absolute bottom-0 left-0 right-0 h-16 z-20 opacity-70 bg-gradient-to-t from-black to-transparent">
                        <canvas ref={canvasRef} className="w-full h-full" width={600} height={100} />
                    </div>

                    {state.isProcessing && (
                       <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/80 z-30 font-mono">
                           <Spinner />
                           <span className="text-[#f09d51] mt-4 animate-pulse">UPLOADING STREAM_DATA...</span>
                       </div>
                    )}
                 </div>
             </div>
             
             {/* Physical Controls below monitor */}
             <div className="mt-8 flex justify-center gap-6">
                  {!isRecording && !state.isProcessing && (
                      <button 
                        onClick={handleStartRecording}
                        className="w-20 h-20 rounded-full bg-gradient-to-b from-[#f06543] to-[#c04523] border-4 border-[#1a1c1e] shadow-[0_0_0_4px_#25292b,0_10px_20px_rgba(0,0,0,0.5),inset_0_2px_5px_rgba(255,255,255,0.3)] active:scale-95 active:shadow-none transition-all flex items-center justify-center group"
                      >
                         <div className="w-8 h-8 bg-white/20 rounded-full blur-sm group-hover:bg-white/40 transition-colors"></div>
                      </button>
                  )}
                  {isRecording && (
                      <button 
                        onClick={handleStopRecordingAndSubmit}
                        disabled={state.isProcessing}
                        className="w-20 h-20 rounded-full bg-gradient-to-b from-[#3d4346] to-[#313638] border-4 border-[#1a1c1e] shadow-[0_0_0_4px_#25292b,0_10px_20px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.1)] active:scale-95 active:shadow-none transition-all flex items-center justify-center"
                      >
                         <div className="w-6 h-6 bg-[#f06543] rounded-sm shadow-[0_0_10px_#f06543]"></div>
                      </button>
                  )}
             </div>
        </div>

        {/* Right: Teleprompter / Question Card */}
        <div className="space-y-6">
           <Card className="min-h-[300px] flex flex-col relative" noPadding>
              <div className="bg-[#25292b] px-6 py-4 border-b border-black flex justify-between items-center">
                 <span className="font-mono text-xs text-[#5c6368]">Q_INDEX: {state.currentQuestionIndex + 1}/{state.questions.length}</span>
                 <Badge color="blue">{question.type}</Badge>
              </div>
              <div className="flex-1 p-8 flex items-center">
                 <h2 className="text-3xl md:text-4xl font-bold text-[#e8e9eb] leading-tight drop-shadow-md">
                   "{question.text}"
                 </h2>
              </div>
              <div className="px-6 py-4 bg-[#1a1c1e] border-t border-white/5">
                 <div className="flex items-start gap-3">
                    <Zap className="w-5 h-5 text-[#f09d51] mt-0.5" />
                    <p className="text-sm text-[#e0dfd5] font-mono leading-relaxed">
                      <span className="text-[#f09d51] font-bold">CONTEXT:</span> {question.context}
                    </p>
                 </div>
              </div>
           </Card>

           {/* Stats Panel */}
           <div className="bg-[#25292b] rounded-lg border border-[#4a5054] p-4 flex items-center gap-4 shadow-inner">
               <div className={`p-3 rounded-full border border-[#3d4346] bg-gradient-to-b from-[#313638] to-[#1a1c1e] shadow-md ${isNoisy ? 'text-[#f06543]' : 'text-[#e0dfd5]'}`}>
                  {isNoisy ? <Volume2 className="animate-pulse" /> : <Mic />}
               </div>
               <div className="flex-1 space-y-2">
                  <div className="flex justify-between text-xs font-bold text-[#5c6368] uppercase">
                     <span>Audio Input Level</span>
                     <span className={isNoisy ? "text-[#f06543]" : "text-[#f09d51]"}>{isNoisy ? "WARNING" : "OPTIMAL"}</span>
                  </div>
                  {/* Custom LED Bar */}
                  <div className="flex gap-0.5 h-2">
                     {[...Array(20)].map((_, i) => (
                        <div 
                           key={i} 
                           className={`flex-1 rounded-[1px] ${
                             (noiseLevel / 5) > i 
                               ? (i > 15 ? 'bg-[#f06543] shadow-[0_0_5px_#f06543]' : 'bg-[#f09d51] shadow-[0_0_5px_#f09d51]') 
                               : 'bg-[#313638]'
                           }`} 
                        />
                     ))}
                  </div>
               </div>
           </div>
        </div>
      </div>
    );
  };

  const renderAnswerFeedback = () => {
    const round = state.rounds[state.rounds.length - 1];
    if (!round || !round.feedback) return null;
    const { feedback } = round;

    return (
      <div className="max-w-6xl mx-auto w-full space-y-8 animate-in slide-in-from-bottom-8 duration-500">
        <div className="flex items-center justify-between">
           <h2 className="text-2xl font-black text-[#5c6368] uppercase tracking-widest">Post-Action Report</h2>
           <Button onClick={nextQuestion} className="shadow-xl" variant="primary">
             {state.currentQuestionIndex < state.questions.length - 1 ? "NEXT SEQUENCE >>" : "FINALIZE REPORT"}
           </Button>
        </div>
        
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
          {/* Main Scorecard - Takes up top full width */}
          <div className="md:col-span-12">
             <Card className="bg-gradient-to-br from-[#313638] to-[#25292b]">
                 <div className="flex flex-col md:flex-row gap-8 items-center">
                    <div className="relative">
                        {/* 3D Gauge Circle */}
                        <div className="w-32 h-32 rounded-full bg-[#1a1c1e] shadow-[inset_0_5px_10px_rgba(0,0,0,1),0_1px_0_rgba(255,255,255,0.1)] flex items-center justify-center border-4 border-[#313638]">
                             <div className="text-4xl font-black text-[#e8e9eb]">{feedback.score}</div>
                        </div>
                    </div>
                    <div className="flex-1 space-y-2">
                        <div className="flex items-center gap-3">
                             <Badge color={feedback.score >= 7 ? 'green' : feedback.score >= 4 ? 'yellow' : 'red'}>
                                {feedback.score >= 7 ? 'PASSED' : 'FLAGGED'}
                             </Badge>
                             <span className="text-xs font-mono text-[#5c6368] uppercase">Evaluation Complete</span>
                        </div>
                        <p className="text-lg text-[#e0dfd5] leading-relaxed font-light border-l-2 border-[#f06543] pl-4">
                            {feedback.summary}
                        </p>
                    </div>
                 </div>
             </Card>
          </div>

          {/* Visuals Column */}
          <div className="md:col-span-5 space-y-6">
             <div className="bg-[#1a1c1e] p-1 rounded-xl shadow-[inset_0_1px_3px_rgba(0,0,0,0.5)] border border-[#4a5054]">
                <div className="bg-[#25292b] px-4 py-2 rounded-t-lg border-b border-black text-xs font-bold text-[#5c6368] uppercase tracking-widest flex items-center gap-2">
                    <Eye className="w-4 h-4" /> Biometric Analysis
                </div>
                <div className="p-4 space-y-5">
                    {[
                        { label: 'Eye Contact', val: feedback.eyeContactScore, color: 'text-[#f09d51]' },
                        { label: 'Posture', val: feedback.bodyLanguageScore, color: 'text-[#e0dfd5]' },
                        { label: 'Confidence', val: feedback.confidenceScore, color: 'text-[#e8e9eb]' },
                        { label: 'Vocal Tone', val: feedback.toneScore, color: 'text-[#f06543]' },
                    ].map((m) => (
                        <div key={m.label}>
                            <div className="flex justify-between text-sm mb-1 font-mono">
                                <span className={m.color}>{m.label}</span>
                                <span className="text-white">{m.val}/10</span>
                            </div>
                            <ProgressBar current={m.val} total={10} />
                        </div>
                    ))}
                    <div className="pt-2 border-t border-white/5">
                        <div className="flex justify-between text-sm mb-1 font-mono text-[#f09d51]">
                            <span>Speaking Pace</span>
                            <span>{feedback.speakingPace}</span>
                        </div>
                    </div>
                </div>
             </div>
          </div>

          {/* Text/Content Column */}
          <div className="md:col-span-7 space-y-6">
             <div className="bg-[#1a1c1e] p-1 rounded-xl shadow-[inset_0_1px_3px_rgba(0,0,0,0.5)] border border-[#4a5054] h-full">
                <div className="bg-[#25292b] px-4 py-2 rounded-t-lg border-b border-black text-xs font-bold text-[#5c6368] uppercase tracking-widest flex items-center gap-2">
                    <FileText className="w-4 h-4" /> Content Logic
                </div>
                <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="col-span-2 space-y-4">
                        {[
                            { label: 'Clarity', val: feedback.clarityScore },
                            { label: 'STAR Method', val: feedback.starAdherenceScore },
                        ].map(m => (
                            <div key={m.label} className="flex items-center gap-4">
                                <span className="w-24 text-xs font-bold text-[#5c6368] uppercase text-right">{m.label}</span>
                                <ProgressBar current={m.val} total={10} />
                                <span className="w-8 text-xs font-mono text-right">{m.val}</span>
                            </div>
                        ))}
                    </div>

                    <div className="bg-red-900/10 border border-red-900/30 p-4 rounded-lg">
                        <h5 className="text-red-400 text-xs font-bold uppercase mb-3 flex items-center gap-2">
                             <AlertTriangle className="w-3 h-3" /> Errors Detected
                        </h5>
                        <ul className="text-sm space-y-2 text-[#e0dfd5]">
                            {feedback.mistakes.map((m,i) => <li key={i} className="flex gap-2"><span className="text-[#f06543]">•</span>{m}</li>)}
                        </ul>
                    </div>
                    <div className="bg-green-900/10 border border-green-900/30 p-4 rounded-lg">
                        <h5 className="text-green-400 text-xs font-bold uppercase mb-3 flex items-center gap-2">
                             <CheckCircle className="w-3 h-3" /> Optimizations
                        </h5>
                        <ul className="text-sm space-y-2 text-[#e0dfd5]">
                            {feedback.improvements.map((m,i) => <li key={i} className="flex gap-2"><span className="text-[#f09d51]">•</span>{m}</li>)}
                        </ul>
                    </div>
                </div>
             </div>
          </div>
        </div>
      </div>
    );
  };

  const renderReport = () => {
    if (!state.finalFeedback) return null;
    const { finalFeedback, rounds } = state;
    const scoreData = rounds.map((r, i) => ({ name: `Q${i + 1}`, score: r.feedback?.score || 0 }));

    return (
      <div className="max-w-5xl mx-auto w-full space-y-10 pb-12 animate-in fade-in duration-700">
        <div className="text-center space-y-6">
          <div className="inline-block relative">
             <div className="absolute inset-0 bg-[#f06543] blur-[60px] opacity-20"></div>
             <Card className="relative z-10 px-12 py-8 bg-[#313638] border-t border-white/10" noPadding>
                <div className="text-xs text-[#5c6368] font-bold uppercase tracking-[0.2em] mb-2">Cumulative Performance</div>
                <div className="text-7xl font-black text-transparent bg-clip-text bg-gradient-to-b from-[#e8e9eb] to-[#5c6368] drop-shadow-sm">
                   {finalFeedback.overallScore}
                </div>
             </Card>
          </div>
          <h1 className="text-3xl font-bold text-[#e8e9eb] uppercase tracking-tight">Mission Debrief</h1>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
           <Card title="Tactical Analysis" className="h-full">
             <div className="space-y-6">
                 <div>
                    <span className="text-xs font-bold text-[#f06543] uppercase tracking-wide block mb-1">Content</span>
                    <p className="text-[#e0dfd5] text-sm leading-relaxed">{finalFeedback.answerQualitySummary}</p>
                 </div>
                 <div className="h-px bg-white/5"></div>
                 <div>
                    <span className="text-xs font-bold text-[#f09d51] uppercase tracking-wide block mb-1">Delivery</span>
                    <p className="text-[#e0dfd5] text-sm leading-relaxed">{finalFeedback.communicationDeliverySummary}</p>
                 </div>
             </div>
           </Card>

           <div className="space-y-6">
              <div className="bg-[#25292b] rounded-xl border border-red-900/30 p-1 shadow-lg">
                 <div className="bg-red-950/30 px-4 py-2 border-b border-red-900/20 text-xs font-bold text-red-400 uppercase tracking-widest">
                    Critical Failures
                 </div>
                 <div className="p-4">
                     <ul className="space-y-3">
                        {finalFeedback.rejectionReasons.map((reason, i) => (
                        <li key={i} className="flex gap-3 text-sm text-[#e0dfd5]">
                            <span className="font-mono text-[#f06543]">0{i+1}</span>
                            <span>{reason}</span>
                        </li>
                        ))}
                    </ul>
                 </div>
              </div>

              <div className="bg-[#25292b] rounded-xl border border-green-900/30 p-1 shadow-lg">
                 <div className="bg-green-950/30 px-4 py-2 border-b border-green-900/20 text-xs font-bold text-green-400 uppercase tracking-widest">
                    Remediation Protocol (7-Day)
                 </div>
                 <div className="p-4">
                     <ul className="space-y-3">
                        {finalFeedback.fixPlan.map((step, i) => (
                        <li key={i} className="flex gap-3 text-sm text-[#e0dfd5]">
                            <span className="font-mono text-[#f09d51]">DAY_{i+1}</span>
                            <span>{step}</span>
                        </li>
                        ))}
                    </ul>
                 </div>
              </div>
           </div>
        </div>

        <Card title="Data Visualization" className="h-80">
           <ResponsiveContainer width="100%" height="100%">
              <BarChart data={scoreData}>
                <XAxis dataKey="name" stroke="#5c6368" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis stroke="#5c6368" domain={[0, 10]} fontSize={12} tickLine={false} axisLine={false} />
                <Tooltip 
                  contentStyle={{ backgroundColor: '#1a1c1e', borderColor: '#313638', color: '#e8e9eb', boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.5)' }}
                  cursor={{fill: 'rgba(255,255,255,0.05)'}}
                />
                <Bar dataKey="score" fill="url(#barGradient)" radius={[4, 4, 0, 0]} />
                <defs>
                    <linearGradient id="barGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#f09d51" stopOpacity={1}/>
                        <stop offset="100%" stopColor="#d08d41" stopOpacity={0.8}/>
                    </linearGradient>
                </defs>
              </BarChart>
            </ResponsiveContainer>
        </Card>
        
        <div className="flex justify-center pt-8">
          <Button onClick={() => window.location.reload()} variant="secondary" className="px-10 py-4 shadow-2xl border-t border-white/10">
            REBOOT SYSTEM
          </Button>
        </div>
      </div>
    );
  };

  // --- Layout ---

  return (
    <div className="min-h-screen text-[#e8e9eb] selection:bg-[#f06543] selection:text-[#313638]">
      {/* Heavy Industrial Navbar */}
      <nav className="border-b border-black bg-[#25292b] shadow-[0_4px_20px_rgba(0,0,0,0.5)] sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            {/* Logo Badge */}
            <div className="w-10 h-10 bg-gradient-to-b from-[#313638] to-[#1a1c1e] rounded-lg flex items-center justify-center shadow-[0_2px_5px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.2)] border border-[#4a5054]">
              <span className="font-black text-[#f06543] text-xl drop-shadow-md">M</span>
            </div>
            <span className="font-bold text-xl tracking-tight text-[#e0dfd5] uppercase">MockMate</span>
          </div>
          <div className="flex items-center gap-4">
             <div className="h-2 w-2 rounded-full bg-[#f09d51] shadow-[0_0_8px_#f09d51] animate-pulse"></div>
             <span className="font-mono text-xs text-[#5c6368] uppercase tracking-widest hidden sm:block">System Online</span>
             {state.step !== AppStep.WELCOME && (
                <button onClick={resetApp} className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-[#313638] border border-[#4a5054] text-[#e0dfd5] hover:text-[#e8e9eb] hover:bg-[#3d4346] transition-colors shadow-sm font-bold text-xs uppercase tracking-wide">
                   <Home className="w-4 h-4" />
                   <span className="hidden sm:inline">Home</span>
                </button>
             )}
          </div>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        {state.step === AppStep.WELCOME && renderWelcome()}
        {(state.step === AppStep.INPUT_MODE_SELECTION || state.step === AppStep.ANALYZING) && renderInputSelection()}
        {state.step === AppStep.INTERVIEW_READY && renderInterviewReady()}
        {state.step === AppStep.INTERVIEW_ACTIVE && renderActiveQuestion()}
        {state.step === AppStep.INTERVIEW_FEEDBACK && renderAnswerFeedback()}
        {(state.step === AppStep.FINAL_ANALYSIS || state.step === AppStep.REPORT) && (
           state.step === AppStep.FINAL_ANALYSIS 
             ? <div className="flex flex-col items-center justify-center h-[60vh] space-y-8">
                 <div className="relative">
                    <div className="absolute inset-0 bg-[#f09d51] blur-xl opacity-20"></div>
                    <Spinner /> 
                 </div>
                 <p className="text-xl font-mono text-[#f09d51] animate-pulse tracking-widest">COMPILING_REPORT...</p>
               </div>
             : renderReport()
        )}
      </main>
    </div>
  );
}