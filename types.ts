export enum AppStep {
  WELCOME = 'WELCOME',
  INPUT_MODE_SELECTION = 'INPUT_MODE_SELECTION', // Renamed from RESUME_INPUT for clarity, though we can keep logic mapping
  ANALYZING = 'ANALYZING', // Generalizing ANALYZING_RESUME
  INTERVIEW_READY = 'INTERVIEW_READY',
  INTERVIEW_ACTIVE = 'INTERVIEW_ACTIVE',
  INTERVIEW_FEEDBACK = 'INTERVIEW_FEEDBACK', // Immediate feedback after an answer
  FINAL_ANALYSIS = 'FINAL_ANALYSIS',
  REPORT = 'REPORT'
}

export enum InputMode {
  RESUME = 'RESUME',
  TOPIC = 'TOPIC',
  CUSTOM_QUESTIONS = 'CUSTOM_QUESTIONS'
}

export enum QuestionType {
  TECHNICAL = 'TECHNICAL',
  BEHAVIORAL = 'BEHAVIORAL'
}

export interface CandidateProfile {
  jobRole: string;
  topSkills: string[];
  summary: string;
}

export interface Question {
  id: string;
  text: string;
  type: QuestionType;
  context: string; // Why it was asked
}

export interface AnswerFeedback {
  score: number;
  summary: string;
  mistakes: string[];
  improvements: string[];
  
  // Content Metrics
  clarityScore: number;       // 0-10
  concisenessScore: number;   // 0-10
  starAdherenceScore: number; // 0-10

  // Visual & Audio Delivery Metrics (HR Perspective)
  confidenceScore: number;    // 0-10
  eyeContactScore: number;    // 0-10
  bodyLanguageScore: number;  // 0-10
  toneScore: number;          // 0-10
  speakingPace: 'Slow' | 'Optimal' | 'Fast';

  // Raw Data
  durationSeconds: number;
}

export interface InterviewRound {
  question: Question;
  feedback: AnswerFeedback | null;
}

export interface FinalFeedback {
  answerQualitySummary: string;
  communicationDeliverySummary: string;
  overallReadiness: string; // Low, Medium, High
  rejectionReasons: string[];
  fixPlan: string[]; // 7-day plan
  overallScore: number;
}

export interface AppState {
  step: AppStep;
  inputMode: InputMode;
  resumeText: string;
  customJobRole: string; // Used for Topic mode or override
  customQuestionsText: string; // Used for Custom Questions mode
  profile: CandidateProfile | null;
  questions: Question[];
  currentQuestionIndex: number;
  rounds: InterviewRound[];
  finalFeedback: FinalFeedback | null;
  isProcessing: boolean;
  error: string | null;
}