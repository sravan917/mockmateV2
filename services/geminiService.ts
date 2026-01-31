import { GoogleGenAI, Type, Schema } from "@google/genai";
import { CandidateProfile, Question, QuestionType, AnswerFeedback, FinalFeedback } from "../types";

// Initialize Gemini Client
const apiKey = process.env.API_KEY;
if (!apiKey) {
  console.error("API_KEY is missing from environment variables.");
}

const ai = new GoogleGenAI({ apiKey: apiKey || 'dummy-key-to-prevent-crash' });

// We use gemini-3-flash-preview for text tasks
const TEXT_MODEL = "gemini-3-flash-preview"; 
// We use gemini-3-flash-preview for multimodal analysis
const MULTIMODAL_MODEL = "gemini-3-flash-preview"; 

// --- Schemas ---

const profileSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    jobRole: { type: Type.STRING, description: "Most suitable job role" },
    topSkills: { type: Type.ARRAY, items: { type: Type.STRING }, description: "Top 5 technical/professional skills" },
    summary: { type: Type.STRING, description: "2-line summary of candidate" }
  },
  required: ["jobRole", "topSkills", "summary"]
};

const questionsSchema: Schema = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: {
      text: { type: Type.STRING, description: "The interview question text" },
      type: { type: Type.STRING, enum: ["TECHNICAL", "BEHAVIORAL"] },
      context: { type: Type.STRING, description: "Why this question was selected" }
    },
    required: ["text", "type", "context"]
  }
};

const answerEvalSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    score: { type: Type.NUMBER, description: "Score from 0-10 based on relevance" },
    clarityScore: { type: Type.NUMBER, description: "Score 0-10 for logical flow" },
    concisenessScore: { type: Type.NUMBER, description: "Score 0-10 for conciseness" },
    confidenceScore: { type: Type.NUMBER, description: "Score 0-10 for overall confidence" },
    starAdherenceScore: { type: Type.NUMBER, description: "Score 0-10 for STAR method" },
    
    // Visual Metrics
    eyeContactScore: { type: Type.NUMBER, description: "Score 0-10 for maintaining eye contact with camera" },
    bodyLanguageScore: { type: Type.NUMBER, description: "Score 0-10 for posture and professional demeanor" },
    toneScore: { type: Type.NUMBER, description: "Score 0-10 for vocal variety and professional tone" },
    speakingPace: { type: Type.STRING, enum: ["Slow", "Optimal", "Fast"], description: "Assessment of speaking pace based on audio duration and word count" },

    summary: { type: Type.STRING, description: "Short score summary" },
    mistakes: { type: Type.ARRAY, items: { type: Type.STRING }, description: "3 specific mistakes (content or visual)" },
    improvements: { type: Type.ARRAY, items: { type: Type.STRING }, description: "3 actionable improvements (content or visual)" }
  },
  required: ["score", "clarityScore", "concisenessScore", "confidenceScore", "starAdherenceScore", "eyeContactScore", "bodyLanguageScore", "toneScore", "speakingPace", "summary", "mistakes", "improvements"]
};

const finalFeedbackSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    answerQualitySummary: { type: Type.STRING, description: "Summary of content quality across all answers" },
    communicationDeliverySummary: { type: Type.STRING, description: "Summary of delivery (visuals, tone, pace)" },
    overallReadiness: { type: Type.STRING, enum: ["High", "Medium", "Low"], description: "Overall interview readiness" },
    rejectionReasons: { type: Type.ARRAY, items: { type: Type.STRING }, description: "Top 3 reasons for potential rejection" },
    fixPlan: { type: Type.ARRAY, items: { type: Type.STRING }, description: "7-day fix plan" },
    overallScore: { type: Type.INTEGER, description: "Overall mock interview score out of 100" }
  },
  required: ["answerQualitySummary", "communicationDeliverySummary", "overallReadiness", "rejectionReasons", "fixPlan", "overallScore"]
};

// --- API Functions ---

export const analyzeResume = async (resumeText: string): Promise<CandidateProfile> => {
  const prompt = `
    You are MockMate. Analyze this resume text. 
    1. Identify the most suitable job role.
    2. Extract top 5 relevant skills.
    3. Summarize profile in 2 lines.
    
    Resume:
    ${resumeText.substring(0, 10000)}
  `;

  try {
    const response = await ai.models.generateContent({
      model: TEXT_MODEL,
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: profileSchema
      }
    });

    const text = response.text;
    if (!text) throw new Error("No response from Gemini");
    return JSON.parse(text) as CandidateProfile;
  } catch (error) {
    console.error("Resume Analysis Error:", error);
    throw error;
  }
};

export const generateQuestions = async (resumeText: string, jobRole: string): Promise<Question[]> => {
  const prompt = `
    Generate 5 interview questions for a ${jobRole} role based strictly on the resume below.
    - 3 Technical questions.
    - 2 Behavioral questions.
    - For each, explain WHY (context) it was selected.
    
    Resume:
    ${resumeText.substring(0, 10000)}
  `;

  try {
    return await fetchQuestionsInternal(prompt);
  } catch (error) {
    console.error("Question Gen Error:", error);
    throw new Error("Failed to generate questions.");
  }
};

export const generateQuestionsFromTopic = async (topic: string): Promise<Question[]> => {
  const prompt = `
    Generate 5 interview questions strictly related to the Job Role or Topic: "${topic}".
    - 3 Technical/Hard Skill questions.
    - 2 Behavioral/Soft Skill questions.
    - For each, explain context (key concept being tested).
  `;
  return await fetchQuestionsInternal(prompt);
};

export const formatCustomQuestions = async (rawText: string): Promise<Question[]> => {
  const prompt = `
    The user has provided the following list of interview questions. 
    Please format them into a structured JSON array.
    Determine the 'type' (TECHNICAL or BEHAVIORAL) and generate a brief 'context' (why this question is important) for each.

    User's Questions:
    ${rawText.substring(0, 5000)}
  `;
  return await fetchQuestionsInternal(prompt);
};

// Helper to avoid duplicating the API call logic
async function fetchQuestionsInternal(prompt: string): Promise<Question[]> {
  try {
    const response = await ai.models.generateContent({
      model: TEXT_MODEL,
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: questionsSchema
      }
    });

    const text = response.text;
    if (!text) throw new Error("No response from Gemini");
    const rawQuestions = JSON.parse(text) as any[];
    
    return rawQuestions.map((q, index) => ({
      id: `q-${index}`,
      text: q.text,
      type: q.type as QuestionType,
      context: q.context
    }));
  } catch (error) {
    throw error;
  }
}

export const evaluateAnswer = async (
  question: Question, 
  audioBase64: string,
  frames: string[],
  noiseLevelStatus: string,
  audioMimeType: string = "audio/webm"
): Promise<Omit<AnswerFeedback, 'durationSeconds'>> => {
  
  // Construct parts: Audio first, then Images
  const parts: any[] = [
    {
      inlineData: {
        data: audioBase64,
        mimeType: audioMimeType
      }
    }
  ];

  // Add frames (snapshots)
  // Ensure we don't send empty frames which might cause 400 errors
  frames.forEach(frame => {
    if (frame && frame.length > 100) { // Simple check for non-empty payload
        parts.push({
            inlineData: {
                data: frame,
                mimeType: "image/jpeg"
            }
        });
    }
  });

  const prompt = `
    You are an expert HR Interviewer. 
    
    Input Data:
    1. Audio recording of the answer.
    2. Several snapshot images taken during the answer (use these to judge static body language, background, and eye contact).
    3. Background Noise Status: ${noiseLevelStatus}
    
    Question Asked: "${question.text}"
    
    CRITICAL INSTRUCTION:
    First, verify if there is intelligible speech in the audio.
    - If the audio is silent, contains only background noise, or is just breathing/static:
      -> Set 'score' to 0.
      -> Set 'summary' to "No speech detected. Please check your microphone and try again."
      -> Do NOT hallucinate an answer.
    
    If speech is detected, proceed with:
    
    Tasks:
    1. Content Analysis (from Audio):
       - Did they answer the question?
       - Was it clear/concise?
       - STAR method usage?
       
    2. Visual Analysis (from Snapshots):
       - Eye Contact: Looking at camera?
       - Body Language: Posture?
       - Appearance: Professional environment?

    3. Delivery (from Audio):
       - Tone: Confident or monotonous?
       - Pace: Evaluate speaking pace (Slow/Optimal/Fast). Consider word count relative to duration.

    Be brutally honest. If the noise status is "High", penalize the confidence/professionalism score slightly and mention it.
  `;

  try {
    const response = await ai.models.generateContent({
      model: MULTIMODAL_MODEL, 
      contents: {
        parts: [...parts, { text: prompt }]
      },
      config: {
        responseMimeType: "application/json",
        responseSchema: answerEvalSchema
      }
    });

    const text = response.text;
    if (!text) throw new Error("No response from Gemini");
    return JSON.parse(text);
  } catch (error) {
    console.error("Evaluation Error:", error);
    return {
      score: 0,
      clarityScore: 0,
      concisenessScore: 0,
      confidenceScore: 0,
      starAdherenceScore: 0,
      eyeContactScore: 0,
      bodyLanguageScore: 0,
      toneScore: 0,
      speakingPace: "Slow",
      summary: "Could not evaluate. Please check internet connection.",
      mistakes: ["Processing failed"],
      improvements: ["Check connection", "Retry answer"]
    };
  }
};

export const generateFinalReport = async (
  profile: CandidateProfile,
  rounds: { question: Question; feedback: AnswerFeedback | null }[]
): Promise<FinalFeedback> => {
  
  // Construct a transcript summary for the context window
  const transcript = rounds.map((r, i) => `
    Q${i+1} (${r.question.type}): ${r.question.text}
    Metrics: 
      - Content Score: ${r.feedback?.score}
      - Eye Contact: ${r.feedback?.eyeContactScore}
      - Body Language: ${r.feedback?.bodyLanguageScore}
      - Tone: ${r.feedback?.toneScore}
      - Pace: ${r.feedback?.speakingPace}
      - Confidence: ${r.feedback?.confidenceScore}
  `).join("\n---\n");

  const prompt = `
    You are MockMate. Provide a BRUTALLY HONEST final feedback report for this webcam interview session.
    
    Candidate Role: ${profile.jobRole}
    
    Session Summary:
    ${transcript}
    
    Task:
    1. Summarize Answer Quality.
    2. Summarize Visual & Audio Delivery.
    3. Determine Overall Readiness (High/Medium/Low).
    4. Give top 3 Rejection Reasons.
    5. Give a 7-day fix plan.
    6. Assign an overall score (0-100).
    
    Tone: Direct, honest, practical. No fluff.
  `;

  try {
    const response = await ai.models.generateContent({
      model: TEXT_MODEL,
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: finalFeedbackSchema
      }
    });

    const text = response.text;
    if (!text) throw new Error("No response from Gemini");
    return JSON.parse(text) as FinalFeedback;
  } catch (error) {
    console.error("Final Report Error:", error);
    throw new Error("Failed to generate final report.");
  }
};