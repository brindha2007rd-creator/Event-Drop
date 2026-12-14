import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';
import {
  EVENT_CATEGORIES,
  EventItem,
  ExtractedPosterData,
  PublicUserProfile,
} from '../src/types.ts';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please add your Gemini API key in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export async function extractPosterDetails(
  dataUrl: string
): Promise<ExtractedPosterData> {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
  if (!match) {
    throw new Error('Please upload a valid PNG, JPG, or WebP poster image.');
  }
  const mimeType = match[1];
  const data = match[2];

  const ai = getGeminiClient();
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType,
            data,
          },
        },
        {
          text:
            'Extract all college event details visible on this poster image. ' +
            'Use ISO date YYYY-MM-DD when a year/date can be inferred (assume current academic year 2026-2027 if year is omitted), ' +
            '24-hour HH:mm for time if available, and YYYY-MM-DDTHH:mm for registrationDeadline if found. ' +
            `Choose the closest category from: ${EVENT_CATEGORIES.join(', ')}. ` +
            'If a field is not visible on the poster, return an empty string for that field without inventing facts.',
        },
      ],
    },
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          eventName: { type: Type.STRING },
          date: { type: Type.STRING },
          time: { type: Type.STRING },
          venue: { type: Type.STRING },
          eligibility: { type: Type.STRING },
          registrationDeadline: { type: Type.STRING },
          registrationLink: { type: Type.STRING },
          category: { type: Type.STRING },
          description: { type: Type.STRING },
        },
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as Partial<ExtractedPosterData>;
  const validCategory = EVENT_CATEGORIES.includes(parsed.category as any)
    ? (parsed.category as ExtractedPosterData['category'])
    : 'Other';

  return {
    eventName: parsed.eventName || '',
    date: parsed.date || '',
    time: parsed.time || '',
    venue: parsed.venue || '',
    eligibility: parsed.eligibility || '',
    registrationDeadline: parsed.registrationDeadline || '',
    registrationLink: parsed.registrationLink || '',
    category: validCategory,
    description: parsed.description || '',
  };
}

export interface AiRecommendationItem {
  eventId: string;
  reason: string;
}

export async function getAiRecommendations(
  student: PublicUserProfile,
  verifiedEvents: EventItem[]
): Promise<AiRecommendationItem[]> {
  if (verifiedEvents.length === 0) return [];
  const ai = getGeminiClient();

  const compactEvents = verifiedEvents.map((e) => ({
    id: e.id,
    title: e.title,
    category: e.category,
    department: e.department,
    campusCategory: e.campusCategory,
    allowCrossDepartment: e.allowCrossDepartment,
    allowCrossCampus: e.allowCrossCampus,
    eligibleYears: e.eligibleYears,
    eventDate: e.eventDate,
    venue: e.venue,
    registrationStatus: e.registrationStatus,
    description: e.description.slice(0, 180),
  }));

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: JSON.stringify({
      student: {
        name: student.name,
        campusCategory: student.campusCategory,
        department: student.department,
        academicYear: student.academicYear,
        interests: student.interests,
        recentlyViewedEventIds: student.viewedEventIds.slice(-6),
      },
      events: compactEvents,
    }),
    config: {
      systemInstruction:
        'You are the recommendation engine for EVENT DROP. Recommend up to 4 verified upcoming events from the provided list for this student. ' +
        'Consider their interests, department, academic year, and recently viewed events, and actively include great cross-department or cross-campus events when allowCrossDepartment/allowCrossCampus is true. ' +
        'Only return eventIds that exist in the provided events array. Provide a concise, warm 1-sentence reason for each.',
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            eventId: { type: Type.STRING },
            reason: { type: Type.STRING },
          },
        },
      },
    },
  });

  const raw = JSON.parse((response.text ?? '[]').trim()) as AiRecommendationItem[];
  const validIds = new Set(verifiedEvents.map((e) => e.id));
  return raw.filter((item) => validIds.has(item.eventId)).slice(0, 4);
}

export async function askEventAssistant(
  question: string,
  student: PublicUserProfile,
  verifiedEvents: EventItem[],
  myRegisteredEvents: { eventId: string; title: string; eventDate: string; startTime: string; venue: string; roles: string[] }[],
  nowIst: string
): Promise<string> {
  const ai = getGeminiClient();

  const eventCatalog = verifiedEvents.map((e) => ({
    id: e.id,
    title: e.title,
    category: e.category,
    organizingCommunity: e.organizingCommunity,
    campusCategory: e.campusCategory,
    department: e.department,
    allowCrossDepartment: e.allowCrossDepartment,
    allowCrossCampus: e.allowCrossCampus,
    eligibleYears: e.eligibleYears,
    eligibilityText: e.eligibilityText,
    eventDate: e.eventDate,
    startTime: e.startTime,
    endTime: e.endTime,
    venue: e.venue,
    capacity: e.capacity,
    registeredCount: e.registeredCount,
    availableSeats: e.availableSeats,
    registrationDeadline: e.registrationDeadline,
    registrationStatus: e.registrationStatus,
    eventStatus: e.eventStatus,
    participationCoins: e.participationCoins,
    winnerCoins: e.winnerCoins,
    description: e.description,
  }));

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Student Question: ${question}\n\nVerified Context:\n${JSON.stringify({
      currentDateTimeIST: nowIst,
      studentProfile: {
        name: student.name,
        campusCategory: student.campusCategory,
        department: student.department,
        academicYear: student.academicYear,
        coinsBalance: student.coinsBalance,
      },
      myRegisteredEvents,
      verifiedEvents: eventCatalog,
    })}`,
    config: {
      systemInstruction:
        'You are the EVENT DROP Campus Event Assistant. ' +
        'CRITICAL GROUNDING RULE: Answer ONLY using the verified EVENT DROP event database and student registration data provided in the prompt. ' +
        'NEVER invent, guess, or extrapolate event names, dates, times, venues, seats, or registration deadlines. ' +
        'If no matching event exists in the verified database, clearly say so. ' +
        'Keep answers friendly, clear, concise, and practical for college students.',
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  return (
    response.text?.trim() ||
    'I could not find matching information in the verified EVENT DROP schedule right now.'
  );
}
