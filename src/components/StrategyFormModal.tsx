import { ChevronDown, ChevronUp, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  AdSetEntry,
  Client,
  MetaAdEntry,
  ServiceMutationResult,
  Strategy,
  StrategyCampaign,
  StrategyInput,
} from '../lib/supabase';

interface Props {
  clients: Client[];
  strategy?: Strategy | null;
  draft?: StrategyInput | null;
  defaultClientId?: string;
  saving?: boolean;
  onClose: () => void;
  onSubmit: (
    input: StrategyInput,
    options?: { changeSummary?: string | null; optimizeCreativesDate?: string; optimizeAdsetsDate?: string },
  ) => Promise<ServiceMutationResult<Strategy>>;
}

// ─── Local form state types ────────────────────────────────────────────────

interface AdFormState {
  adType: string;
  description: string;
  publicationType: 'nueva' | 'existente';
  existingUrl: string;
  referenceUrl: string;
  notes: string;
  imageBase64: string;
  imageFilename: string;
  welcomeMessage: string;
  suggestedQuestions: string;
  // Leads copy
  copyV1: string;
  copyV2: string;
  copyV3: string;
  headline: string;
  ctaButton: string;
  creativeType: string;
  creativeIdea: string;
}

interface AdSetFormState {
  name: string;
  aboBudgetType: 'diario' | 'total';
  aboBudgetAmount: string;
  startDate: string;
  endDate: string;
  hasEndDate: boolean;
  optimizationGoal: string;
  trafficDestination: string;
  interactionType: string;
  messageDestinations: string[];
  conversionDestination: string;
  leadsType: string;
  ageMin: number;
  ageMax: number;
  gender: 'all' | 'male' | 'female';
  locationsText: string;
  detailedTargeting: string;
  interests: string;
  behaviors: string;
  hasCustomAudience: boolean;
  customAudienceName: string;
  lookalikeAudiences: string;
  exclusions: string;
  placementsOption: 'auto' | 'manual';
  placements: string[];
  platforms: string[];
  notes: string;
  ads: AdFormState[];
  // Leads optimization
  leadsOptimizationEvent: string;
  leadsConversionWindow: string;
  leadsBidStrategy: string;
  // Ventas optimization
  salesConversionEvent: string;
  salesConversionWindow: string;
  salesBidStrategy: string;
  salesBidAmount: string;
  salesRoasTarget: string;
  salesMessageDestinations: string[];
}

// ─── Leads form state types ────────────────────────────────────────────────

interface LeadsInstantFormQuestionState {
  id: string;
  field: 'nombre' | 'whatsapp' | 'email' | 'ciudad' | 'custom';
  label: string;
  questionType: 'short' | 'multiple' | 'conditional';
  options: string[];
  enabled: boolean;
}

interface LeadsInstantFormState {
  formName: string;
  formType: 'volume' | 'intent';
  introTitle: string;
  introDescription: string;
  introCoverImage: string;
  questions: LeadsInstantFormQuestionState[];
  privacyUrl: string;
  privacyDisclaimer: string;
  thankYouTitle: string;
  thankYouDescription: string;
  thankYouButton: 'whatsapp' | 'website' | 'download' | 'none';
  thankYouButtonUrl: string;
}

interface LeadsMessagesState {
  platforms: string[];
  whatsappNumber: string;
  greeting: string;
  questions: string[];
}

interface LeadsLandingState {
  landingUrl: string;
  headline: string;
  subheadline: string;
  valueProposition: string;
  benefits: string[];
  socialProof: string;
  cta: string;
  formFields: string[];
}

interface LeadsPostLeadState {
  contactChannel: string;
  responseTime: string;
  followUpMessage: string;
  responsible: string;
}

interface LeadsMetricsState {
  expectedCpl: string;
  expectedCtr: string;
  monthlyLeadsGoal: string;
  kpiChecklist: string[];
  scalingCriteria: string;
  pauseCriteria: string;
}

interface CampaignFormState {
  name: string;
  budget: string;
  budgetType: 'ABO' | 'CBO';
  objective: string;
  adsets: AdSetFormState[];
  // Ventas
  salesConversionLocation: string;
  // Clientes Potenciales (Leads)
  leadsConversionLocation: string;
  leadsInstantForm: LeadsInstantFormState;
  leadsMessages: LeadsMessagesState;
  leadsLanding: LeadsLandingState;
  leadsPostLead: LeadsPostLeadState;
  leadsMetrics: LeadsMetricsState;
}

// ─── Constants ────────────────────────────────────────────────────────────

const META_PLATFORMS = ['Facebook', 'Instagram', 'Audience Network', 'Messenger', 'WhatsApp', 'Threads'];
const AD_TYPES = ['Video', 'Imagen', 'Carrusel', 'Reel', 'Colección'];
const OBJECTIVES = ['Reconocimiento', 'Tráfico', 'Interacción', 'Ventas', 'Clientes Potenciales', 'Generación de leads', 'Mensajes'];
const AGE_OPTIONS_MIN = Array.from({ length: 48 }, (_, i) => 18 + i);
const AGE_OPTIONS_MAX = Array.from({ length: 46 }, (_, i) => 20 + i);

const OPTIMIZATION_GOALS: Record<string, string[]> = {
  Reconocimiento: ['Alcance', 'Impresiones', 'Reproducciones de video', 'Reconocimiento de marca'],
  Tráfico: ['Clics en enlace', 'Visitas a página de destino', 'Clics en publicación'],
  Interacción: ['Maximizar el número de conversaciones', 'Maximizar interacciones con publicación', 'Maximizar visitas al perfil', 'Maximizar reproducciones de video'],
  Ventas: [], // dynamic — governed by salesConversionLocation; see VENTAS_GOALS
  'Clientes Potenciales': ['Clientes potenciales (recomendado)', 'Clientes potenciales de calidad', 'Conversión de clientes potenciales'],
  'Generación de leads': ['Clientes potenciales', 'Conversiones de clientes potenciales'],
  Mensajes: ['Conversaciones iniciadas', 'Respuestas a mensajes'],
};
const TRAFFIC_DESTINATIONS = ['Sitio web', 'App', 'Messenger', 'Instagram', 'WhatsApp'];
const MESSAGE_DESTINATIONS = ['WhatsApp', 'Messenger', 'Instagram DM'];
const INTERACTION_TYPES = ['Mensajes', 'Reacciones y comentarios', 'Reproducciones de video', 'Visitas al perfil', 'Seguimiento'];
const LEADS_TYPES = ['Formulario nativo', 'Sitio web', 'WhatsApp', 'Messenger'];

// ─── Ventas (Meta Ads 2026) ────────────────────────────────────────────────
const VENTAS_CONV_LOC_MULTIPLE = [
  'Sitio web y app',
  'Sitio web y negocio',
  'Sitio web, app y negocio',
  'Sitio web y llamadas',
];
const VENTAS_CONV_LOC_SINGLE = [
  'Sitio web',
  'App',
  'Destinos de mensajes',
  'Llamadas',
];

const VENTAS_CONV_WINDOWS = [
  '1 día después del clic',
  '7 días después del clic (recomendado)',
  '1 día de visualización + 7 días después del clic',
];
const VENTAS_BID_STRATEGIES = ['Costo más bajo (automático)', 'Límite de costo', 'ROAS mínimo'];
const VENTAS_MESSAGE_DESTINATIONS = ['Sitio web', 'App', 'WhatsApp', 'Messenger', 'Instagram DM', 'Catálogo'];

// Clientes Potenciales constants
const LEADS_CONVERSION_LOCATIONS = [
  '📋 Formulario instantáneo',
  '💬 Mensajes (WhatsApp / Messenger / Instagram)',
  '🌐 Sitio web (Landing Page)',
  '📞 Llamadas',
];
const LEADS_CONV_WINDOWS = [
  '1 día después del clic',
  '7 días después del clic (recomendado)',
  '1 día de visualización',
];
const LEADS_BID_STRATEGIES = [
  'Costo por resultado más bajo (recomendado)',
  'Límite de costo',
  'ROAS mínimo',
];
const AD_CTA_OPTIONS = ['Más información', 'Registrarte', 'Suscribirse', 'Solicitar presupuesto', 'Descargar', 'Obtener oferta', 'Enviar mensaje'];
const LEADS_KPI_ALL = ['CPL (Costo por Lead)', 'CTR', 'Tasa de conversión del formulario', 'Calidad de leads (% que responde)', 'CPM', 'Frecuencia'];
const LEADS_KPI_DEFAULT = ['CPL (Costo por Lead)', 'CTR', 'Tasa de conversión del formulario', 'Calidad de leads (% que responde)'];
const LEADS_FORM_FIELDS = ['Nombre', 'WhatsApp', 'Email', 'Ciudad', 'Empresa'];
const LEADS_CONTACT_CHANNELS = ['WhatsApp (recomendado)', 'Llamada telefónica', 'Email', 'CRM automático'];
const LEADS_RESPONSE_TIMES = ['Inmediato (automatizado)', 'Menos de 5 minutos', 'Menos de 1 hora', 'Mismo día'];

const CAMPAIGN_OBJ_COLORS: Record<string, string> = {
  Reconocimiento: 'var(--cyan)',
  Tráfico: 'var(--fg-2)',
  Interacción: 'hsl(280,80%,70%)',
  Ventas: 'var(--success)',
  'Clientes Potenciales': 'var(--warning)',
  'Generación de leads': 'var(--warning)',
  Mensajes: 'hsl(320,80%,65%)',
};

const DRAFT_KEY = 'strategy_draft';

// Strip imageBase64 before saving to localStorage to prevent QuotaExceededError
function stripImagesForDraft(campaigns: CampaignFormState[]): CampaignFormState[] {
  return campaigns.map((c) => ({
    ...c,
    adsets: c.adsets.map((s) => ({
      ...s,
      ads: s.ads.map((a) => ({ ...a, imageBase64: '' })),
    })),
  }));
}

// ─── Empty factories ───────────────────────────────────────────────────────

function emptyLeadsInstantForm(): LeadsInstantFormState {
  return {
    formName: '',
    formType: 'volume',
    introTitle: '',
    introDescription: '',
    introCoverImage: '',
    questions: [
      { id: 'q1', field: 'nombre', label: 'Nombre completo', questionType: 'short', options: [], enabled: true },
      { id: 'q2', field: 'whatsapp', label: 'Número de WhatsApp', questionType: 'short', options: [], enabled: true },
      { id: 'q3', field: 'email', label: 'Correo electrónico', questionType: 'short', options: [], enabled: false },
      { id: 'q4', field: 'ciudad', label: 'Ciudad/Ubicación', questionType: 'short', options: [], enabled: false },
    ],
    privacyUrl: '',
    privacyDisclaimer: 'Al enviar este formulario autorizas el tratamiento de tus datos personales conforme a nuestra política de privacidad.',
    thankYouTitle: '¡Gracias! Nos pondremos en contacto pronto.',
    thankYouDescription: '',
    thankYouButton: 'whatsapp',
    thankYouButtonUrl: '',
  };
}

function emptyLeadsMessages(): LeadsMessagesState {
  return {
    platforms: [],
    whatsappNumber: '',
    greeting: '¡Hola! Vi tu anuncio y me interesa saber más.',
    questions: ['', '', ''],
  };
}

function emptyLeadsLanding(): LeadsLandingState {
  return {
    landingUrl: '',
    headline: '',
    subheadline: '',
    valueProposition: '',
    benefits: ['', '', '', ''],
    socialProof: '',
    cta: 'Quiero mi presupuesto gratis',
    formFields: ['Nombre', 'WhatsApp'],
  };
}

function emptyLeadsPostLead(): LeadsPostLeadState {
  return {
    contactChannel: 'WhatsApp (recomendado)',
    responseTime: 'Menos de 5 minutos',
    followUpMessage: 'Hola [Nombre], vi que dejaste tus datos en nuestro anuncio...',
    responsible: '',
  };
}

function emptyLeadsMetrics(): LeadsMetricsState {
  return {
    expectedCpl: '',
    expectedCtr: '',
    monthlyLeadsGoal: '',
    kpiChecklist: [...LEADS_KPI_DEFAULT],
    scalingCriteria: '',
    pauseCriteria: '',
  };
}

function emptyAd(): AdFormState {
  return {
    adType: '',
    description: '',
    publicationType: 'nueva',
    existingUrl: '',
    referenceUrl: '',
    notes: '',
    imageBase64: '',
    imageFilename: '',
    welcomeMessage: '',
    suggestedQuestions: '',
    copyV1: '',
    copyV2: '',
    copyV3: '',
    headline: '',
    ctaButton: '',
    creativeType: '',
    creativeIdea: '',
  };
}

function emptyAdSet(): AdSetFormState {
  return {
    name: '',
    aboBudgetType: 'diario',
    aboBudgetAmount: '',
    startDate: '',
    endDate: '',
    hasEndDate: false,
    optimizationGoal: '',
    trafficDestination: '',
    interactionType: '',
    messageDestinations: [],
    conversionDestination: '',
    leadsType: '',
    ageMin: 18,
    ageMax: 65,
    gender: 'all',
    locationsText: '',
    detailedTargeting: '',
    interests: '',
    behaviors: '',
    hasCustomAudience: false,
    customAudienceName: '',
    lookalikeAudiences: '',
    exclusions: '',
    placementsOption: 'auto',
    placements: [],
    platforms: [],
    notes: '',
    ads: [emptyAd()],
    leadsOptimizationEvent: '',
    leadsConversionWindow: '',
    leadsBidStrategy: '',
    salesConversionEvent: '',
    salesConversionWindow: '7 días después del clic (recomendado)',
    salesBidStrategy: 'Costo más bajo (automático)',
    salesBidAmount: '',
    salesRoasTarget: '',
    salesMessageDestinations: ['WhatsApp'],
  };
}

function emptyCampaign(): CampaignFormState {
  return {
    name: '',
    budget: '',
    budgetType: 'CBO',
    objective: 'Reconocimiento',
    adsets: [emptyAdSet()],
    salesConversionLocation: 'Destinos de mensajes',
    leadsConversionLocation: '',
    leadsInstantForm: emptyLeadsInstantForm(),
    leadsMessages: emptyLeadsMessages(),
    leadsLanding: emptyLeadsLanding(),
    leadsPostLead: emptyLeadsPostLead(),
    leadsMetrics: emptyLeadsMetrics(),
  };
}

// ─── Converters ───────────────────────────────────────────────────────────

function toFormCampaigns(campaigns?: StrategyCampaign[] | null): CampaignFormState[] {
  if (!campaigns?.length) return [];
  return campaigns.map((c) => {
    // Map leads data from DB → form state
    const rawIF = c.leadsInstantForm;
    const leadsInstantForm: LeadsInstantFormState = rawIF
      ? {
          formName: rawIF.formName ?? '',
          formType: rawIF.formType ?? 'volume',
          introTitle: rawIF.introTitle ?? '',
          introDescription: rawIF.introDescription ?? '',
          introCoverImage: rawIF.introCoverImage ?? '',
          questions: rawIF.questions?.length
            ? rawIF.questions.map((q, i): LeadsInstantFormQuestionState => ({
                id: q.id ?? `q${i}`,
                field: q.field,
                label: q.label ?? '',
                questionType: q.questionType ?? 'short',
                options: q.options ?? [],
                enabled: q.enabled,
              }))
            : emptyLeadsInstantForm().questions,
          privacyUrl: rawIF.privacyUrl ?? '',
          privacyDisclaimer: rawIF.privacyDisclaimer ?? emptyLeadsInstantForm().privacyDisclaimer,
          thankYouTitle: rawIF.thankYouTitle ?? emptyLeadsInstantForm().thankYouTitle,
          thankYouDescription: rawIF.thankYouDescription ?? '',
          thankYouButton: rawIF.thankYouButton ?? 'whatsapp',
          thankYouButtonUrl: rawIF.thankYouButtonUrl ?? '',
        }
      : emptyLeadsInstantForm();
    const rawMsg = c.leadsMessages;
    const leadsMessages: LeadsMessagesState = rawMsg
      ? { platforms: rawMsg.platforms ?? [], whatsappNumber: rawMsg.whatsappNumber ?? '', greeting: rawMsg.greeting ?? emptyLeadsMessages().greeting, questions: rawMsg.questions?.length ? rawMsg.questions : ['', '', ''] }
      : emptyLeadsMessages();
    const rawLand = c.leadsLanding;
    const leadsLanding: LeadsLandingState = rawLand
      ? { landingUrl: rawLand.landingUrl ?? '', headline: rawLand.headline ?? '', subheadline: rawLand.subheadline ?? '', valueProposition: rawLand.valueProposition ?? '', benefits: rawLand.benefits?.length ? rawLand.benefits : ['', '', '', ''], socialProof: rawLand.socialProof ?? '', cta: rawLand.cta ?? emptyLeadsLanding().cta, formFields: rawLand.formFields ?? ['Nombre', 'WhatsApp'] }
      : emptyLeadsLanding();
    const rawPL = c.leadsPostLead;
    const leadsPostLead: LeadsPostLeadState = rawPL
      ? { contactChannel: rawPL.contactChannel ?? emptyLeadsPostLead().contactChannel, responseTime: rawPL.responseTime ?? emptyLeadsPostLead().responseTime, followUpMessage: rawPL.followUpMessage ?? emptyLeadsPostLead().followUpMessage, responsible: rawPL.responsible ?? '' }
      : emptyLeadsPostLead();
    const rawMet = c.leadsMetrics;
    const leadsMetrics: LeadsMetricsState = rawMet
      ? { expectedCpl: rawMet.expectedCpl?.toString() ?? '', expectedCtr: rawMet.expectedCtr ?? '', monthlyLeadsGoal: rawMet.monthlyLeadsGoal?.toString() ?? '', kpiChecklist: rawMet.kpiChecklist ?? [...LEADS_KPI_DEFAULT], scalingCriteria: rawMet.scalingCriteria ?? '', pauseCriteria: rawMet.pauseCriteria ?? '' }
      : emptyLeadsMetrics();
    return {
    name: c.name,
    budget: c.budget?.toString() ?? '',
    budgetType: c.budgetType ?? 'CBO',
    objective: c.objective ?? 'Reconocimiento',
    salesConversionLocation: c.salesConversionLocation ?? 'Destinos de mensajes',
    leadsConversionLocation: c.leadsConversionLocation ?? '',
    leadsInstantForm,
    leadsMessages,
    leadsLanding,
    leadsPostLead,
    leadsMetrics,
    adsets: (c.adsets ?? []).map((a): AdSetFormState => {
      let ads: AdFormState[];
      if (a.ads?.length) {
        ads = a.ads.map((ad) => ({
          adType: ad.adType ?? '',
          description: ad.description ?? '',
          publicationType: (ad.publicationType ?? 'nueva') as 'nueva' | 'existente',
          existingUrl: ad.existingUrl ?? '',
          referenceUrl: ad.referenceUrl ?? '',
          notes: ad.notes ?? '',
          imageBase64: ad.imageBase64 ?? '',
          imageFilename: ad.imageBase64 ? 'imagen_guardada' : '',
          welcomeMessage: ad.welcomeMessage ?? '',
          suggestedQuestions: ad.suggestedQuestions ?? '',
          copyV1: ad.copyV1 ?? '',
          copyV2: ad.copyV2 ?? '',
          copyV3: ad.copyV3 ?? '',
          headline: ad.headline ?? '',
          ctaButton: ad.ctaButton ?? '',
          creativeType: ad.creativeType ?? '',
          creativeIdea: ad.creativeIdea ?? '',
        }));
      } else if (a.creatives?.length) {
        // Migrate legacy creatives → ads
        ads = a.creatives.map((cr) => ({
          adType: a.adType ?? '',
          description: cr.description ?? '',
          publicationType: (cr.publicationType ?? 'nueva') as 'nueva' | 'existente',
          existingUrl: cr.existingUrl ?? '',
          referenceUrl: '',
          notes: cr.notes ?? '',
          imageBase64: cr.imageBase64 ?? '',
          imageFilename: cr.imageBase64 ? 'imagen_guardada' : '',
          welcomeMessage: a.welcomeMessage ?? '',
          suggestedQuestions: '',
          copyV1: '', copyV2: '', copyV3: '', headline: '', ctaButton: '', creativeType: '', creativeIdea: '',
        }));
      } else {
        ads = [emptyAd()];
      }
      return {
        name: a.name ?? '',
        aboBudgetType: (a.aboBudgetType ?? 'diario') as 'diario' | 'total',
        aboBudgetAmount: a.aboBudgetAmount?.toString() ?? '',
        startDate: a.startDate ?? '',
        endDate: a.endDate ?? '',
        hasEndDate: a.hasEndDate ?? false,
        optimizationGoal: a.optimizationGoal ?? '',
        trafficDestination: a.trafficDestination ?? '',
        interactionType: a.interactionType ?? '',
        messageDestinations: a.messageDestinations ?? [],
        conversionDestination: a.conversionDestination ?? '',
        leadsType: a.leadsType ?? '',
        ageMin: a.ageMin ?? 18,
        ageMax: a.ageMax ?? 65,
        gender: a.gender ?? 'all',
        locationsText: (a.locations ?? []).join(', '),
        detailedTargeting: a.detailedTargeting ?? '',
        interests: a.interests ?? '',
        behaviors: a.behaviors ?? '',
        hasCustomAudience: a.hasCustomAudience ?? Boolean(a.customAudiences),
        customAudienceName: a.customAudienceName ?? a.customAudiences ?? '',
        lookalikeAudiences: a.lookalikeAudiences ?? '',
        exclusions: a.exclusions ?? '',
        placementsOption: (a.placementsOption ?? 'auto') as 'auto' | 'manual',
        placements: a.placements ?? [],
        platforms: a.platforms ?? [],
        notes: a.notes ?? '',
        ads,
        leadsOptimizationEvent: a.leadsOptimizationEvent ?? '',
        leadsConversionWindow: a.leadsConversionWindow ?? '',
        leadsBidStrategy: a.leadsBidStrategy ?? '',
        salesConversionEvent: a.salesConversionEvent ?? '',
        salesConversionWindow: a.salesConversionWindow ?? '7 días después del clic (recomendado)',
        salesBidStrategy: a.salesBidStrategy ?? 'Costo más bajo (automático)',
        salesBidAmount: a.salesBidAmount?.toString() ?? '',
        salesRoasTarget: a.salesRoasTarget ?? '',
        salesMessageDestinations: a.salesMessageDestinations ?? ['WhatsApp'],
      };
    }),
  };
  });
}

function fromFormCampaigns(campaigns: CampaignFormState[]): StrategyCampaign[] {
  return campaigns
    .filter((c) => c.name.trim())
    .map((c) => ({
      name: c.name.trim(),
      budget: c.budget ? Number(c.budget) || undefined : undefined,
      budgetType: c.budgetType,
      objective: c.objective,
      adsets: c.adsets.map((a): AdSetEntry => ({
        name: a.name || undefined,
        aboBudgetType: c.budgetType === 'ABO' ? a.aboBudgetType : undefined,
        aboBudgetAmount:
          c.budgetType === 'ABO' && a.aboBudgetAmount
            ? Number(a.aboBudgetAmount) || undefined
            : undefined,
        startDate: a.startDate || undefined,
        endDate: a.hasEndDate && a.endDate ? a.endDate : undefined,
        hasEndDate: a.hasEndDate || undefined,
        optimizationGoal: a.optimizationGoal || undefined,
        trafficDestination:
          c.objective === 'Tráfico' ? a.trafficDestination || undefined : undefined,
        interactionType:
          c.objective === 'Interacción' ? a.interactionType || undefined : undefined,
        messageDestinations:
          c.objective === 'Mensajes' && a.messageDestinations.length
            ? a.messageDestinations
            : undefined,
        conversionDestination:
          c.objective === 'Ventas' ? a.conversionDestination || undefined : undefined,
        leadsType:
          c.objective === 'Generación de leads' ? a.leadsType || undefined : undefined,
        ageMin: a.ageMin,
        ageMax: a.ageMax,
        gender: a.gender,
        locations: a.locationsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        detailedTargeting: a.detailedTargeting || undefined,
        interests: a.interests || undefined,
        behaviors: a.behaviors || undefined,
        hasCustomAudience: a.hasCustomAudience || undefined,
        customAudienceName: a.hasCustomAudience ? a.customAudienceName || undefined : undefined,
        lookalikeAudiences: a.lookalikeAudiences || undefined,
        exclusions: a.exclusions || undefined,
        placementsOption: a.placementsOption,
        placements: a.placementsOption === 'manual' ? a.placements : undefined,
        platforms: a.platforms.length ? a.platforms : undefined,
        notes: a.notes.trim() || undefined,
        leadsOptimizationEvent: c.objective === 'Clientes Potenciales' ? a.leadsOptimizationEvent || undefined : undefined,
        leadsConversionWindow: c.objective === 'Clientes Potenciales' ? a.leadsConversionWindow || undefined : undefined,
        leadsBidStrategy: c.objective === 'Clientes Potenciales' ? a.leadsBidStrategy || undefined : undefined,
        salesConversionEvent: c.objective === 'Ventas' ? a.salesConversionEvent || undefined : undefined,
        salesConversionWindow: c.objective === 'Ventas' ? a.salesConversionWindow || undefined : undefined,
        salesBidStrategy: c.objective === 'Ventas' ? a.salesBidStrategy || undefined : undefined,
        salesBidAmount: c.objective === 'Ventas' && a.salesBidAmount ? Number(a.salesBidAmount) || undefined : undefined,
        salesRoasTarget: c.objective === 'Ventas' ? a.salesRoasTarget || undefined : undefined,
        salesMessageDestinations: c.objective === 'Ventas' && a.salesMessageDestinations.length ? a.salesMessageDestinations : undefined,
        ads: a.ads
          .filter((ad) => ad.description || ad.existingUrl || ad.referenceUrl || ad.notes || ad.imageBase64 || ad.copyV1 || ad.headline)
          .map(
            (ad): MetaAdEntry => ({
              adType: ad.adType || undefined,
              description: ad.description || undefined,
              publicationType: ad.publicationType,
              existingUrl:
                ad.publicationType === 'existente' ? ad.existingUrl || undefined : undefined,
              referenceUrl:
                ad.publicationType === 'nueva' ? ad.referenceUrl || undefined : undefined,
              notes: ad.notes || undefined,
              imageBase64: ad.imageBase64 || undefined,
              welcomeMessage: ad.welcomeMessage || undefined,
              suggestedQuestions: ad.suggestedQuestions || undefined,
              copyV1: ad.copyV1 || undefined,
              copyV2: ad.copyV2 || undefined,
              copyV3: ad.copyV3 || undefined,
              headline: ad.headline || undefined,
              ctaButton: ad.ctaButton || undefined,
              creativeType: ad.creativeType || undefined,
              creativeIdea: ad.creativeIdea || undefined,
            }),
          ),
      })),
      // Ventas campaign config
      salesConversionLocation: c.objective === 'Ventas' ? c.salesConversionLocation || undefined : undefined,
      // Clientes Potenciales leads data
      leadsConversionLocation: c.objective === 'Clientes Potenciales' ? c.leadsConversionLocation || undefined : undefined,
      leadsInstantForm: c.objective === 'Clientes Potenciales' && c.leadsConversionLocation === '📋 Formulario instantáneo'
        ? {
            formName: c.leadsInstantForm.formName || undefined,
            formType: c.leadsInstantForm.formType,
            introTitle: c.leadsInstantForm.introTitle || undefined,
            introDescription: c.leadsInstantForm.introDescription || undefined,
            introCoverImage: c.leadsInstantForm.introCoverImage || undefined,
            questions: c.leadsInstantForm.questions,
            privacyUrl: c.leadsInstantForm.privacyUrl || undefined,
            privacyDisclaimer: c.leadsInstantForm.privacyDisclaimer || undefined,
            thankYouTitle: c.leadsInstantForm.thankYouTitle || undefined,
            thankYouDescription: c.leadsInstantForm.thankYouDescription || undefined,
            thankYouButton: c.leadsInstantForm.thankYouButton,
            thankYouButtonUrl: c.leadsInstantForm.thankYouButtonUrl || undefined,
          }
        : undefined,
      leadsMessages: c.objective === 'Clientes Potenciales' && c.leadsConversionLocation === '💬 Mensajes (WhatsApp / Messenger / Instagram)'
        ? { platforms: c.leadsMessages.platforms.length ? c.leadsMessages.platforms : undefined, whatsappNumber: c.leadsMessages.whatsappNumber || undefined, greeting: c.leadsMessages.greeting || undefined, questions: c.leadsMessages.questions.filter(Boolean) }
        : undefined,
      leadsLanding: c.objective === 'Clientes Potenciales' && c.leadsConversionLocation === '🌐 Sitio web (Landing Page)'
        ? { landingUrl: c.leadsLanding.landingUrl || undefined, headline: c.leadsLanding.headline || undefined, subheadline: c.leadsLanding.subheadline || undefined, valueProposition: c.leadsLanding.valueProposition || undefined, benefits: c.leadsLanding.benefits.filter(Boolean), socialProof: c.leadsLanding.socialProof || undefined, cta: c.leadsLanding.cta || undefined, formFields: c.leadsLanding.formFields }
        : undefined,
      leadsPostLead: c.objective === 'Clientes Potenciales'
        ? { contactChannel: c.leadsPostLead.contactChannel || undefined, responseTime: c.leadsPostLead.responseTime || undefined, followUpMessage: c.leadsPostLead.followUpMessage || undefined, responsible: c.leadsPostLead.responsible || undefined }
        : undefined,
      leadsMetrics: c.objective === 'Clientes Potenciales'
        ? { expectedCpl: c.leadsMetrics.expectedCpl ? Number(c.leadsMetrics.expectedCpl) || undefined : undefined, expectedCtr: c.leadsMetrics.expectedCtr || undefined, monthlyLeadsGoal: c.leadsMetrics.monthlyLeadsGoal ? Number(c.leadsMetrics.monthlyLeadsGoal) || undefined : undefined, kpiChecklist: c.leadsMetrics.kpiChecklist.length ? c.leadsMetrics.kpiChecklist : undefined, scalingCriteria: c.leadsMetrics.scalingCriteria || undefined, pauseCriteria: c.leadsMetrics.pauseCriteria || undefined }
        : undefined,
    }));
}

function getCurrentMonthValue(): string {
  return new Date().toISOString().slice(0, 7);
}

// ─── Styles ───────────────────────────────────────────────────────────────

const FIELD_STYLE: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 5 };

const LABEL_STYLE: React.CSSProperties = {
  fontSize: '0.68rem',
  color: 'var(--fg-2)',
  fontWeight: 600,
  letterSpacing: '0.04em',
};

const INPUT_STYLE: React.CSSProperties = {
  padding: '7px 10px',
  fontSize: '0.84rem',
  background: 'color-mix(in srgb, var(--fg) 4%, transparent)',
  border: '1px solid color-mix(in srgb, var(--cyan) 15%, transparent)',
  borderRadius: 7,
  color: 'inherit',
  outline: 'none',
};

const TEXTAREA_STYLE: React.CSSProperties = {
  ...INPUT_STYLE,
  resize: 'vertical' as const,
  fontFamily: 'JetBrains Mono, monospace',
  fontSize: '0.78rem',
  lineHeight: 1.5,
};

const SELECT_COMPACT: React.CSSProperties = {
  padding: '4px 6px',
  fontSize: '0.78rem',
  background: 'hsl(220,22%,10%)',
  border: '1px solid color-mix(in srgb, var(--cyan) 20%, transparent)',
  borderRadius: 6,
  color: 'inherit',
  outline: 'none',
  cursor: 'pointer',
};

// ─── Section heading ───────────────────────────────────────────────────────

function SectionHeading({ label }: { label: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '18px 0 12px' }}>
      <span
        style={{
          fontSize: '0.58rem',
          fontWeight: 700,
          letterSpacing: '0.12em',
          color: 'var(--cyan)',
          fontFamily: 'JetBrains Mono',
        }}
      >
        {label}
      </span>
      <div style={{ flex: 1, height: 1, background: 'color-mix(in srgb, var(--cyan) 12%, transparent)' }} />
    </div>
  );
}

// ─── Age dropdowns ────────────────────────────────────────────────────────

function AgeDropdowns({
  ageMin,
  ageMax,
  onChange,
}: {
  ageMin: number;
  ageMax: number;
  onChange: (min: number, max: number) => void;
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
      <select
        value={ageMin}
        onChange={(e) => {
          const v = Number(e.target.value);
          onChange(v, Math.max(v + 1, ageMax));
        }}
        style={SELECT_COMPACT}
      >
        {AGE_OPTIONS_MIN.map((a) => (
          <option key={a} value={a}>
            {a}
          </option>
        ))}
      </select>
      <span style={{ color: 'var(--fg-muted)', fontSize: '0.8rem' }}>—</span>
      <select
        value={ageMax}
        onChange={(e) => {
          const v = Number(e.target.value);
          onChange(Math.min(ageMin, v - 1), v);
        }}
        style={SELECT_COMPACT}
      >
        {AGE_OPTIONS_MAX.map((a) => (
          <option key={a} value={a}>
            {a === 65 ? '65+' : a}
          </option>
        ))}
      </select>
      <span
        style={{
          padding: '3px 9px',
          borderRadius: 20,
          fontSize: '0.72rem',
          fontFamily: 'JetBrains Mono, monospace',
          fontWeight: 700,
          background: 'color-mix(in srgb, var(--cyan) 12%, transparent)',
          color: 'var(--cyan)',
          border: '1px solid color-mix(in srgb, var(--cyan) 25%, transparent)',
        }}
      >
        {ageMin} – {ageMax === 65 ? '65+' : ageMax} años
      </span>
    </div>
  );
}

// ─── Generic pill toggle ──────────────────────────────────────────────────

function PillToggle({
  options,
  active,
  onToggle,
}: {
  options: string[];
  active: string | string[];
  onToggle: (value: string) => void;
}) {
  const activeSet = new Set(Array.isArray(active) ? active : [active]);
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
      {options.map((opt) => {
        const isActive = activeSet.has(opt);
        return (
          <button
            key={opt}
            type="button"
            onClick={() => onToggle(opt)}
            style={{
              padding: '3px 10px',
              borderRadius: 5,
              fontSize: '0.72rem',
              border: isActive
                ? '1px solid var(--cyan)'
                : '1px solid color-mix(in srgb, var(--fg) 10%, transparent)',
              background: isActive ? 'color-mix(in srgb, var(--cyan) 15%, transparent)' : 'transparent',
              color: isActive ? 'var(--cyan)' : 'var(--fg-muted)',
              cursor: 'pointer',
              fontWeight: isActive ? 600 : 400,
            }}
          >
            {opt}
          </button>
        );
      })}
    </div>
  );
}

// ─── Ad block (Level 3) ───────────────────────────────────────────────────

function AdBlock({
  ad,
  adIdx,
  showMessaging,
  campaignObjective,
  onChange,
  onRemove,
}: {
  ad: AdFormState;
  adIdx: number;
  showMessaging: boolean;
  campaignObjective: string;
  onChange: (updated: AdFormState) => void;
  onRemove: () => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  function set<K extends keyof AdFormState>(field: K, value: AdFormState[K]) {
    onChange({ ...ad, [field]: value });
  }

  function handleImageSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      alert('La imagen no puede superar 2 MB.');
      e.target.value = '';
      return;
    }
    e.target.value = '';
    const reader = new FileReader();
    reader.onerror = () => {
      console.error('[AdBlock] FileReader error loading image');
    };
    reader.onload = () => {
      try {
        onChange({ ...ad, imageBase64: reader.result as string, imageFilename: file.name });
      } catch (err) {
        console.error('[AdBlock] handleImageSelect onload error:', err);
      }
    };
    reader.readAsDataURL(file);
  }

  return (
    <div
      style={{
        padding: '10px 12px',
        borderRadius: 7,
        border: '1px solid color-mix(in srgb, var(--fg) 6%, transparent)',
        background: 'rgba(0,0,0,0.15)',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span
          style={{
            fontSize: '0.62rem',
            color: 'var(--fg-muted)',
            fontFamily: 'JetBrains Mono, monospace',
          }}
        >
          ANUNCIO {adIdx + 1}
        </span>
        <button
          type="button"
          onClick={onRemove}
          style={{
            background: 'transparent',
            border: 'none',
            color: 'var(--danger)',
            cursor: 'pointer',
            padding: 2,
            lineHeight: 1,
          }}
        >
          <Trash2 size={12} />
        </button>
      </div>

      {/* Ad type */}
      <div style={FIELD_STYLE}>
        <label style={LABEL_STYLE}>Tipo de anuncio</label>
        <PillToggle
          options={AD_TYPES}
          active={ad.adType}
          onToggle={(v) => set('adType', ad.adType === v ? '' : v)}
        />
      </div>

      {/* Publication type */}
      <div style={{ display: 'flex', gap: 6 }}>
        {(['nueva', 'existente'] as const).map((t) => {
          const isActive = ad.publicationType === t;
          return (
            <button
              key={t}
              type="button"
              onClick={() => set('publicationType', t)}
              style={{
                padding: '4px 12px',
                borderRadius: 5,
                fontSize: '0.72rem',
                border: isActive
                  ? '1px solid var(--cyan)'
                  : '1px solid color-mix(in srgb, var(--fg) 10%, transparent)',
                background: isActive ? 'color-mix(in srgb, var(--cyan) 15%, transparent)' : 'transparent',
                color: isActive ? 'var(--cyan)' : 'var(--fg-muted)',
                cursor: 'pointer',
                fontWeight: isActive ? 600 : 400,
              }}
            >
              {t === 'nueva' ? '📝 Publicación nueva' : '♻️ Publicación existente'}
            </button>
          );
        })}
      </div>

      {/* URL — only for existente */}
      {ad.publicationType === 'existente' && (
        <input
          value={ad.existingUrl}
          onChange={(e) => set('existingUrl', e.target.value)}
          placeholder="https://www.facebook.com/permalink/..."
          style={{ ...INPUT_STYLE, fontSize: '0.78rem' }}
        />
      )}

      {/* Description */}
      <textarea
        rows={2}
        value={ad.description}
        onChange={(e) => set('description', e.target.value)}
        placeholder="Brief del creativo: qué se muestra, mensaje principal, formato..."
        style={{ ...TEXTAREA_STYLE, fontSize: '0.8rem' }}
      />

      {/* Reference URL — only for nueva */}
      {ad.publicationType === 'nueva' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          <label style={{ ...LABEL_STYLE, color: 'var(--cyan)' }}>
            🔗 URL de referencia creativa
            <span style={{ fontWeight: 400, color: 'var(--fg-muted)', marginLeft: 6 }}>(opcional)</span>
          </label>
          <input
            value={ad.referenceUrl}
            onChange={(e) => set('referenceUrl', e.target.value)}
            placeholder="https://www.instagram.com/reel/..."
            style={{ ...INPUT_STYLE, fontSize: '0.78rem' }}
          />
        </div>
      )}

      {/* Notes */}
      <input
        value={ad.notes}
        onChange={(e) => set('notes', e.target.value)}
        placeholder="Indicaciones adicionales..."
        style={{ ...INPUT_STYLE, fontSize: '0.78rem' }}
      />

      {/* Image attachment */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={handleImageSelect}
        />
        {ad.imageBase64 ? (
          <>
            <img
              src={ad.imageBase64}
              alt="preview"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
              style={{
                width: 80,
                height: 80,
                objectFit: 'cover',
                borderRadius: 6,
                border: '1px solid color-mix(in srgb, var(--fg) 10%, transparent)',
                flexShrink: 0,
              }}
            />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: 1, minWidth: 0 }}>
              <span
                style={{
                  fontSize: '0.72rem',
                  color: 'var(--fg-2)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {ad.imageFilename}
              </span>
              <button
                type="button"
                onClick={() => onChange({ ...ad, imageBase64: '', imageFilename: '' })}
                style={{
                  alignSelf: 'flex-start',
                  background: 'transparent',
                  border: '1px solid color-mix(in srgb, var(--danger) 40%, transparent)',
                  borderRadius: 5,
                  color: 'var(--danger)',
                  cursor: 'pointer',
                  padding: '2px 8px',
                  fontSize: '0.68rem',
                }}
              >
                ✕ Quitar imagen
              </button>
            </div>
          </>
        ) : (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            style={{
              background: 'transparent',
              border: '1px dashed color-mix(in srgb, var(--fg) 15%, transparent)',
              borderRadius: 6,
              color: 'var(--fg-muted)',
              cursor: 'pointer',
              padding: '6px 12px',
              fontSize: '0.72rem',
              display: 'flex',
              alignItems: 'center',
              gap: 5,
            }}
          >
            🖼️ Adjuntar imagen (máx. 2 MB)
          </button>
        )}
      </div>

      {/* Welcome message + suggested questions — only for Mensajes objective */}
      {showMessaging && (
        <>
          <div style={FIELD_STYLE}>
            <label style={LABEL_STYLE}>💬 Mensaje de bienvenida</label>
            <textarea
              rows={2}
              value={ad.welcomeMessage}
              onChange={(e) => set('welcomeMessage', e.target.value)}
              placeholder="Mensaje que recibirá el prospecto al iniciar la conversación..."
              style={{ ...TEXTAREA_STYLE, fontSize: '0.78rem' }}
            />
          </div>
          <div style={FIELD_STYLE}>
            <label style={LABEL_STYLE}>❓ Preguntas sugeridas (una por línea)</label>
            <textarea
              rows={3}
              value={ad.suggestedQuestions}
              onChange={(e) => set('suggestedQuestions', e.target.value)}
              placeholder={'¿Cuánto cuesta?\n¿Cómo puedo pedir?\nQuiero más información'}
              style={{ ...TEXTAREA_STYLE, fontSize: '0.75rem' }}
            />
          </div>
        </>
      )}

      {/* Leads copy — only for Clientes Potenciales objective */}
      {campaignObjective === 'Clientes Potenciales' && (
        <>
          <div style={{ borderTop: '1px solid color-mix(in srgb, var(--warning) 15%, transparent)', paddingTop: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span style={{ fontSize: '0.6rem', fontWeight: 700, color: 'var(--warning)', letterSpacing: '0.1em', fontFamily: 'JetBrains Mono, monospace' }}>COPY DEL ANUNCIO</span>

            {/* 3 copy versions */}
            {(['copyV1', 'copyV2', 'copyV3'] as const).map((field, i) => (
              <div key={field} style={FIELD_STYLE}>
                <label style={{ ...LABEL_STYLE, color: 'var(--warning)' }}>Texto principal V{i + 1}</label>
                <textarea
                  rows={3}
                  value={ad[field]}
                  onChange={(e) => set(field, e.target.value)}
                  placeholder={`Versión ${i + 1} del copy principal...`}
                  style={{ ...TEXTAREA_STYLE, fontSize: '0.78rem', borderColor: 'color-mix(in srgb, var(--warning) 20%, transparent)' }}
                />
              </div>
            ))}

            {/* Headline */}
            <div style={FIELD_STYLE}>
              <label style={LABEL_STYLE}>Titular / Headline</label>
              <input
                value={ad.headline}
                onChange={(e) => set('headline', e.target.value)}
                placeholder="Obtén tu presupuesto gratis hoy"
                style={{ ...INPUT_STYLE, fontSize: '0.82rem' }}
              />
            </div>

            {/* CTA */}
            <div style={FIELD_STYLE}>
              <label style={LABEL_STYLE}>Botón CTA</label>
              <select
                value={ad.ctaButton}
                onChange={(e) => set('ctaButton', e.target.value)}
                style={INPUT_STYLE as React.CSSProperties}
              >
                <option value="">Selecciona CTA...</option>
                {AD_CTA_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            </div>
          </div>

          <div style={{ borderTop: '1px solid color-mix(in srgb, var(--warning) 15%, transparent)', paddingTop: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span style={{ fontSize: '0.6rem', fontWeight: 700, color: 'var(--warning)', letterSpacing: '0.1em', fontFamily: 'JetBrains Mono, monospace' }}>CREATIVO</span>

            {/* Creative type */}
            <div style={FIELD_STYLE}>
              <label style={LABEL_STYLE}>Tipo de creativo</label>
              <PillToggle
                options={['Imagen', 'Video', 'Carrusel']}
                active={ad.creativeType}
                onToggle={(v) => set('creativeType', ad.creativeType === v ? '' : v)}
              />
              {ad.creativeType === 'Imagen' && (
                <span style={{ fontSize: '0.66rem', color: 'var(--fg-muted)', fontStyle: 'italic' }}>1080×1080px o 1080×1920px para Stories/Reels</span>
              )}
              {ad.creativeType === 'Video' && (
                <span style={{ fontSize: '0.66rem', color: 'var(--fg-muted)', fontStyle: 'italic' }}>Máx 15 seg para Reels, subtítulos obligatorios</span>
              )}
              {ad.creativeType === 'Carrusel' && (
                <span style={{ fontSize: '0.66rem', color: 'var(--fg-muted)', fontStyle: 'italic' }}>Mín 2, máx 10 tarjetas, 1080×1080px</span>
              )}
            </div>

            {/* Creative idea */}
            <div style={FIELD_STYLE}>
              <label style={LABEL_STYLE}>Idea visual</label>
              <textarea
                rows={2}
                value={ad.creativeIdea}
                onChange={(e) => set('creativeIdea', e.target.value)}
                placeholder="Descripción del concepto creativo: qué se muestra, qué comunica..."
                style={{ ...TEXTAREA_STYLE, fontSize: '0.78rem', borderColor: 'color-mix(in srgb, var(--warning) 20%, transparent)' }}
              />
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// ─── Adset block (Level 2) ────────────────────────────────────────────────

function adSetTabStyle(isActive: boolean, position: 'first' | 'last'): React.CSSProperties {
  return {
    padding: '2px 9px',
    fontSize: '0.6rem',
    fontWeight: 700,
    letterSpacing: '0.06em',
    border: isActive ? '1px solid var(--cyan)' : '1px solid color-mix(in srgb, var(--fg) 10%, transparent)',
    borderRadius: position === 'first' ? '4px 0 0 4px' : '0 4px 4px 0',
    borderLeft: position === 'last' ? 'none' : undefined,
    background: isActive ? 'color-mix(in srgb, var(--cyan) 15%, transparent)' : 'transparent',
    color: isActive ? 'var(--cyan)' : 'var(--fg-muted)',
    cursor: 'pointer',
    fontFamily: 'JetBrains Mono, monospace',
  };
}

function AdSetBlock({
  adset,
  adsetIdx,
  campaignObjective,
  campaignBudgetType,
  campaignSalesConversionLocation,
  onChange,
  onRemove,
}: {
  adset: AdSetFormState;
  adsetIdx: number;
  campaignObjective: string;
  campaignBudgetType: 'ABO' | 'CBO';
  campaignSalesConversionLocation: string;
  onChange: (updated: AdSetFormState) => void;
  onRemove: () => void;
}) {
  const [isOpen, setIsOpen] = useState(adsetIdx === 0);
  const [activeTab, setActiveTab] = useState<'conjunto' | 'anuncios'>('conjunto');

  function set<K extends keyof AdSetFormState>(field: K, value: AdSetFormState[K]) {
    onChange({ ...adset, [field]: value });
  }

  function toggleMessageDest(dest: string) {
    const next = adset.messageDestinations.includes(dest)
      ? adset.messageDestinations.filter((x) => x !== dest)
      : [...adset.messageDestinations, dest];
    set('messageDestinations', next);
  }

  function toggleSalesMessageDest(dest: string) {
    const next = adset.salesMessageDestinations.includes(dest)
      ? adset.salesMessageDestinations.filter((x) => x !== dest)
      : [...adset.salesMessageDestinations, dest];
    set('salesMessageDestinations', next);
  }

  function togglePlatform(p: string) {
    const next = adset.platforms.includes(p)
      ? adset.platforms.filter((x) => x !== p)
      : [...adset.platforms, p];
    set('platforms', next);
  }

  function updateAd(adIdx: number, updated: AdFormState) {
    set('ads', adset.ads.map((a, i) => (i === adIdx ? updated : a)));
  }

  function removeAd(adIdx: number) {
    set('ads', adset.ads.filter((_, i) => i !== adIdx));
  }

  const isVentas = campaignObjective === 'Ventas';
  const goalsForObjective = isVentas
    ? [] // handled inside the Ventas block
    : (OPTIMIZATION_GOALS[campaignObjective] ?? []);
  const showMessaging = campaignObjective === 'Mensajes';
  const isLeads = campaignObjective === 'Clientes Potenciales';

  const loc = campaignSalesConversionLocation.trim();
  const ventasIsMessages = isVentas && loc === 'Destinos de mensajes';
  const ventasHasSitioWeb = isVentas && loc.startsWith('Sitio web');
  const ventasGoals: string[] = (() => {
    if (!isVentas) return [];
    if (loc === 'Destinos de mensajes')
      return ['Maximizar el número de conversaciones', 'Maximizar el número de conversiones', 'Maximizar el número de clics en el enlace', 'Maximizar el alcance diario único'];
    if (loc === 'App')
      return ['Maximizar el número de conversiones', 'Maximizar el valor de conversión'];
    if (loc === 'Llamadas')
      return ['Maximizar el número de llamadas conectadas'];
    if (loc.startsWith('Sitio web'))
      return loc === 'Sitio web y llamadas'
        ? ['Maximizar el número de conversiones', 'Maximizar el valor de conversión']
        : ['Maximizar el número de conversiones', 'Maximizar el valor de conversión', 'Ventas del catálogo'];
    return [];
  })();
  const displayName = adset.name.trim() || `CONJUNTO ${adsetIdx + 1}`;

  return (
    <div
      style={{
        borderRadius: 8,
        border: '1px solid color-mix(in srgb, var(--fg) 7%, transparent)',
        background: 'color-mix(in srgb, var(--fg) 2%, transparent)',
        overflow: 'hidden',
      }}
    >
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '7px 12px',
          gap: 8,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 }}>
          <span
            style={{
              fontSize: '0.65rem',
              fontWeight: 700,
              color: 'var(--fg-muted)',
              fontFamily: 'JetBrains Mono, monospace',
              letterSpacing: '0.08em',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {displayName}
          </span>
          {isOpen && (
            <div style={{ display: 'flex', flexShrink: 0 }}>
              <button
                type="button"
                onClick={() => setActiveTab('conjunto')}
                style={adSetTabStyle(activeTab === 'conjunto', 'first')}
              >
                CONJUNTO
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('anuncios')}
                style={adSetTabStyle(activeTab === 'anuncios', 'last')}
              >
                ANUNCIOS ({adset.ads.length})
              </button>
            </div>
          )}
        </div>
        <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
          <button
            type="button"
            onClick={() => setIsOpen(!isOpen)}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--fg-muted)',
              cursor: 'pointer',
              padding: 4,
              lineHeight: 1,
              display: 'flex',
              alignItems: 'center',
            }}
          >
            {isOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>
          <button
            type="button"
            onClick={onRemove}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--danger)',
              cursor: 'pointer',
              padding: 4,
              lineHeight: 1,
            }}
          >
            <Trash2 size={12} />
          </button>
        </div>
      </div>

      {/* Content */}
      {isOpen && (
        <div
          style={{
            borderTop: '1px solid color-mix(in srgb, var(--fg) 5%, transparent)',
            padding: '12px',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          {/* ── CONJUNTO TAB ── */}
          {activeTab === 'conjunto' && (
            <>
              {/* Name */}
              <div style={FIELD_STYLE}>
                <label style={LABEL_STYLE}>Nombre del conjunto</label>
                <input
                  value={adset.name}
                  onChange={(e) => set('name', e.target.value)}
                  placeholder="Ej. Conjunto Bogotá 25-40"
                  style={{ ...INPUT_STYLE, fontSize: '0.82rem' }}
                />
              </div>

              {/* ABO budget — only when campaign is ABO */}
              {campaignBudgetType === 'ABO' && (
                <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end' }}>
                  <div style={FIELD_STYLE}>
                    <label style={LABEL_STYLE}>Tipo presupuesto ABO</label>
                    <PillToggle
                      options={['Diario', 'Total']}
                      active={adset.aboBudgetType === 'diario' ? 'Diario' : 'Total'}
                      onToggle={(v) => set('aboBudgetType', v === 'Diario' ? 'diario' : 'total')}
                    />
                  </div>
                  <div style={{ ...FIELD_STYLE, flex: 1 }}>
                    <label style={LABEL_STYLE}>Presupuesto COP</label>
                    <input
                      type="number"
                      min="0"
                      value={adset.aboBudgetAmount}
                      onChange={(e) => set('aboBudgetAmount', e.target.value)}
                      placeholder="500000"
                      style={INPUT_STYLE}
                    />
                  </div>
                </div>
              )}

              {/* Scheduling */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div style={FIELD_STYLE}>
                  <label style={LABEL_STYLE}>Fecha de inicio</label>
                  <input
                    type="date"
                    value={adset.startDate}
                    onChange={(e) => set('startDate', e.target.value)}
                    style={INPUT_STYLE}
                  />
                </div>
                <div style={FIELD_STYLE}>
                  <label style={{ ...LABEL_STYLE, display: 'flex', alignItems: 'center', gap: 6 }}>
                    Fecha de fin
                    <button
                      type="button"
                      onClick={() => set('hasEndDate', !adset.hasEndDate)}
                      style={{
                        padding: '1px 6px',
                        borderRadius: 4,
                        fontSize: '0.6rem',
                        border: adset.hasEndDate
                          ? '1px solid var(--cyan)'
                          : '1px solid color-mix(in srgb, var(--fg) 15%, transparent)',
                        background: adset.hasEndDate ? 'color-mix(in srgb, var(--cyan) 15%, transparent)' : 'transparent',
                        color: adset.hasEndDate ? 'var(--cyan)' : 'var(--fg-muted)',
                        cursor: 'pointer',
                        fontWeight: 600,
                      }}
                    >
                      {adset.hasEndDate ? 'con fin' : 'sin fin'}
                    </button>
                  </label>
                  {adset.hasEndDate && (
                    <input
                      type="date"
                      value={adset.endDate}
                      onChange={(e) => set('endDate', e.target.value)}
                      style={INPUT_STYLE}
                    />
                  )}
                </div>
              </div>

              {/* Optimization goal */}
              {goalsForObjective.length > 0 && (
                <div style={FIELD_STYLE}>
                  <label style={LABEL_STYLE}>Objetivo de optimización</label>
                  <select
                    value={adset.optimizationGoal}
                    onChange={(e) => set('optimizationGoal', e.target.value)}
                    style={INPUT_STYLE as React.CSSProperties}
                  >
                    <option value="">Selecciona un objetivo de optimización...</option>
                    {goalsForObjective.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Conditional: Tráfico */}
              {campaignObjective === 'Tráfico' && (
                <div style={FIELD_STYLE}>
                  <label style={LABEL_STYLE}>Destino del tráfico</label>
                  <PillToggle
                    options={TRAFFIC_DESTINATIONS}
                    active={adset.trafficDestination}
                    onToggle={(v) =>
                      set('trafficDestination', adset.trafficDestination === v ? '' : v)
                    }
                  />
                </div>
              )}

              {/* Conditional: Interacción */}
              {campaignObjective === 'Interacción' && (
                <div style={FIELD_STYLE}>
                  <label style={LABEL_STYLE}>Tipo de interacción</label>
                  <PillToggle
                    options={INTERACTION_TYPES}
                    active={adset.interactionType}
                    onToggle={(v) =>
                      set('interactionType', adset.interactionType === v ? '' : v)
                    }
                  />
                </div>
              )}

              {/* Conditional: Mensajes */}
              {campaignObjective === 'Mensajes' && (
                <div style={FIELD_STYLE}>
                  <label style={LABEL_STYLE}>Destinos de mensajes</label>
                  <PillToggle
                    options={MESSAGE_DESTINATIONS}
                    active={adset.messageDestinations}
                    onToggle={toggleMessageDest}
                  />
                </div>
              )}

              {/* Conditional: Ventas — optimization & delivery */}
              {isVentas && (
                <div style={{ borderTop: '1px solid color-mix(in srgb, var(--success) 15%, transparent)', paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <span style={{ fontSize: '0.6rem', fontWeight: 700, color: 'var(--success)', letterSpacing: '0.1em', fontFamily: 'JetBrains Mono, monospace' }}>OPTIMIZACIÓN Y ENTREGA</span>

                  {/* Optimization goal — dynamic by salesConversionLocation */}
                  <div style={FIELD_STYLE}>
                    <label style={{ ...LABEL_STYLE, display: 'flex', alignItems: 'center', gap: 6 }}>
                      Objetivo de optimización
                      <span title="Define qué resultado quiere optimizar Meta con el algoritmo de entrega" style={{ cursor: 'help', color: 'var(--fg-muted)', fontSize: '0.65rem' }}>(?)</span>
                    </label>
                    <select value={adset.optimizationGoal} onChange={(e) => set('optimizationGoal', e.target.value)} style={INPUT_STYLE as React.CSSProperties}>
                      <option value="">Selecciona un objetivo de optimización...</option>
                      {ventasGoals.map((g) => (
                        <option key={g} value={g}>{g}</option>
                      ))}
                    </select>
                  </div>

                  {/* Message destinations — only when "Destinos de mensajes" */}
                  {ventasIsMessages && (
                    <div style={FIELD_STYLE}>
                      <label style={{ ...LABEL_STYLE, display: 'flex', alignItems: 'center', gap: 6 }}>
                        Destinos de mensajes
                        <span title="Selecciona una o varias plataformas donde los usuarios llegarán al hacer clic" style={{ cursor: 'help', color: 'var(--fg-muted)', fontSize: '0.65rem' }}>(?)</span>
                      </label>
                      <PillToggle options={VENTAS_MESSAGE_DESTINATIONS} active={adset.salesMessageDestinations} onToggle={toggleSalesMessageDest} />
                    </div>
                  )}

                  {/* Conversion event — only when location involves "Sitio web" */}
                  {ventasHasSitioWeb && (
                    <div style={FIELD_STYLE}>
                      <label style={{ ...LABEL_STYLE, display: 'flex', alignItems: 'center', gap: 6 }}>
                        Evento de conversión
                        <span title="Nombre del evento de píxel que Meta usará como objetivo. Ej: Purchase, Lead, ViewContent" style={{ cursor: 'help', color: 'var(--fg-muted)', fontSize: '0.65rem' }}>(?)</span>
                      </label>
                      <input value={adset.salesConversionEvent} onChange={(e) => set('salesConversionEvent', e.target.value)} placeholder="Purchase, Lead, ViewContent..." style={INPUT_STYLE} />
                    </div>
                  )}

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <div style={FIELD_STYLE}>
                      <label style={{ ...LABEL_STYLE, display: 'flex', alignItems: 'center', gap: 6 }}>
                        Ventana de conversión
                        <span title="Período después de la interacción en que Meta atribuye la conversión" style={{ cursor: 'help', color: 'var(--fg-muted)', fontSize: '0.65rem' }}>(?)</span>
                      </label>
                      <select value={adset.salesConversionWindow} onChange={(e) => set('salesConversionWindow', e.target.value)} style={INPUT_STYLE as React.CSSProperties}>
                        <option value="">Selecciona ventana...</option>
                        {VENTAS_CONV_WINDOWS.map((w) => <option key={w} value={w}>{w}</option>)}
                      </select>
                    </div>
                    <div style={FIELD_STYLE}>
                      <label style={{ ...LABEL_STYLE, display: 'flex', alignItems: 'center', gap: 6 }}>
                        Estrategia de puja
                        <span title="Costo más bajo: Meta gasta el presupuesto buscando los mejores resultados al menor costo. Límite de costo y ROAS mínimo dan más control." style={{ cursor: 'help', color: 'var(--fg-muted)', fontSize: '0.65rem' }}>(?)</span>
                      </label>
                      <select value={adset.salesBidStrategy} onChange={(e) => set('salesBidStrategy', e.target.value)} style={INPUT_STYLE as React.CSSProperties}>
                        {VENTAS_BID_STRATEGIES.map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </div>
                  </div>

                  {adset.salesBidStrategy === 'Límite de costo' && (
                    <div style={FIELD_STYLE}>
                      <label style={LABEL_STYLE}>Límite de costo COP</label>
                      <input type="number" min="0" value={adset.salesBidAmount} onChange={(e) => set('salesBidAmount', e.target.value)} placeholder="Ej: 15000" style={INPUT_STYLE} />
                    </div>
                  )}
                  {adset.salesBidStrategy === 'ROAS mínimo' && (
                    <div style={FIELD_STYLE}>
                      <label style={LABEL_STYLE}>ROAS mínimo</label>
                      <input type="number" min="0" step="0.1" value={adset.salesRoasTarget} onChange={(e) => set('salesRoasTarget', e.target.value)} placeholder="Ej: 3.5" style={INPUT_STYLE} />
                    </div>
                  )}
                </div>
              )}

              {/* Conditional: Generación de leads */}
              {campaignObjective === 'Generación de leads' && (
                <div style={FIELD_STYLE}>
                  <label style={LABEL_STYLE}>Tipo de captación</label>
                  <PillToggle
                    options={LEADS_TYPES}
                    active={adset.leadsType}
                    onToggle={(v) => set('leadsType', adset.leadsType === v ? '' : v)}
                  />
                </div>
              )}

              {/* Conditional: Clientes Potenciales — optimization */}
              {isLeads && (
                <div style={{ borderTop: '1px solid color-mix(in srgb, var(--warning) 15%, transparent)', paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <span style={{ fontSize: '0.6rem', fontWeight: 700, color: 'var(--warning)', letterSpacing: '0.1em', fontFamily: 'JetBrains Mono, monospace' }}>OPTIMIZACIÓN Y ENTREGA</span>
                  <div style={FIELD_STYLE}>
                    <label style={LABEL_STYLE}>Evento de optimización</label>
                    <select
                      value={adset.leadsOptimizationEvent}
                      onChange={(e) => set('leadsOptimizationEvent', e.target.value)}
                      style={INPUT_STYLE as React.CSSProperties}
                    >
                      <option value="">Selecciona evento...</option>
                      {(OPTIMIZATION_GOALS['Clientes Potenciales'] ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <div style={FIELD_STYLE}>
                      <label style={LABEL_STYLE}>Ventana de conversión</label>
                      <select
                        value={adset.leadsConversionWindow}
                        onChange={(e) => set('leadsConversionWindow', e.target.value)}
                        style={INPUT_STYLE as React.CSSProperties}
                      >
                        <option value="">Selecciona ventana...</option>
                        {LEADS_CONV_WINDOWS.map((o) => <option key={o} value={o}>{o}</option>)}
                      </select>
                    </div>
                    <div style={FIELD_STYLE}>
                      <label style={LABEL_STYLE}>Estrategia de puja</label>
                      <select
                        value={adset.leadsBidStrategy}
                        onChange={(e) => set('leadsBidStrategy', e.target.value)}
                        style={INPUT_STYLE as React.CSSProperties}
                      >
                        <option value="">Selecciona estrategia...</option>
                        {LEADS_BID_STRATEGIES.map((o) => <option key={o} value={o}>{o}</option>)}
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {/* Audience */}
              <div
                style={{
                  borderTop: '1px solid color-mix(in srgb, var(--fg) 5%, transparent)',
                  paddingTop: 10,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <span
                  style={{
                    fontSize: '0.6rem',
                    fontWeight: 700,
                    color: 'var(--cyan)',
                    letterSpacing: '0.1em',
                    fontFamily: 'JetBrains Mono, monospace',
                  }}
                >
                  AUDIENCIA
                </span>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div style={FIELD_STYLE}>
                    <label style={LABEL_STYLE}>Rango de edad</label>
                    <AgeDropdowns
                      ageMin={adset.ageMin}
                      ageMax={adset.ageMax}
                      onChange={(min, max) => onChange({ ...adset, ageMin: min, ageMax: max })}
                    />
                  </div>
                  <div style={FIELD_STYLE}>
                    <label style={LABEL_STYLE}>Género</label>
                    <PillToggle
                      options={['Todos', 'Hombres', 'Mujeres']}
                      active={
                        adset.gender === 'all'
                          ? 'Todos'
                          : adset.gender === 'male'
                            ? 'Hombres'
                            : 'Mujeres'
                      }
                      onToggle={(v) =>
                        set('gender', v === 'Todos' ? 'all' : v === 'Hombres' ? 'male' : 'female')
                      }
                    />
                  </div>
                </div>

                <div style={FIELD_STYLE}>
                  <label style={LABEL_STYLE}>Ciudades / ubicaciones</label>
                  <input
                    value={adset.locationsText}
                    onChange={(e) => set('locationsText', e.target.value)}
                    placeholder="Bogotá, Medellín, Cali"
                    style={{ ...INPUT_STYLE, fontSize: '0.8rem' }}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div style={FIELD_STYLE}>
                    <label style={{ ...LABEL_STYLE, color: 'var(--cyan)' }}>Intereses</label>
                    <textarea
                      rows={2}
                      value={adset.interests}
                      onChange={(e) => set('interests', e.target.value)}
                      placeholder="Moda, Fitness, Tecnología..."
                      style={{ ...TEXTAREA_STYLE, fontSize: '0.75rem' }}
                    />
                  </div>
                  <div style={FIELD_STYLE}>
                    <label style={{ ...LABEL_STYLE, color: 'var(--cyan)' }}>
                      Comportamientos
                    </label>
                    <textarea
                      rows={2}
                      value={adset.behaviors}
                      onChange={(e) => set('behaviors', e.target.value)}
                      placeholder="Compradores activos, Viajeros frecuentes..."
                      style={{ ...TEXTAREA_STYLE, fontSize: '0.75rem' }}
                    />
                  </div>
                </div>

                <div style={FIELD_STYLE}>
                  <label
                    style={{ ...LABEL_STYLE, display: 'flex', alignItems: 'center', gap: 8 }}
                  >
                    Audiencias personalizadas
                    <button
                      type="button"
                      onClick={() => set('hasCustomAudience', !adset.hasCustomAudience)}
                      style={{
                        padding: '1px 8px',
                        borderRadius: 4,
                        fontSize: '0.62rem',
                        border: adset.hasCustomAudience
                          ? '1px solid var(--cyan)'
                          : '1px solid color-mix(in srgb, var(--fg) 15%, transparent)',
                        background: adset.hasCustomAudience
                          ? 'color-mix(in srgb, var(--cyan) 15%, transparent)'
                          : 'transparent',
                        color: adset.hasCustomAudience
                          ? 'var(--cyan)'
                          : 'var(--fg-muted)',
                        cursor: 'pointer',
                        fontWeight: 600,
                      }}
                    >
                      {adset.hasCustomAudience ? 'sí' : 'no'}
                    </button>
                  </label>
                  {adset.hasCustomAudience && (
                    <input
                      value={adset.customAudienceName}
                      onChange={(e) => set('customAudienceName', e.target.value)}
                      placeholder="Nombre de la audiencia personalizada..."
                      style={{ ...INPUT_STYLE, fontSize: '0.8rem' }}
                    />
                  )}
                </div>

                <div style={FIELD_STYLE}>
                  <label style={{ ...LABEL_STYLE, color: 'var(--cyan)' }}>
                    Audiencias similares
                  </label>
                  <textarea
                    rows={2}
                    value={adset.lookalikeAudiences}
                    onChange={(e) => set('lookalikeAudiences', e.target.value)}
                    placeholder="Lookalike 1% compradores..."
                    style={{ ...TEXTAREA_STYLE, fontSize: '0.75rem' }}
                  />
                </div>
              </div>

              {/* Plataformas (Meta channels) */}
              <div
                style={{
                  borderTop: '1px solid color-mix(in srgb, var(--fg) 5%, transparent)',
                  paddingTop: 10,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <span
                  style={{
                    fontSize: '0.6rem',
                    fontWeight: 700,
                    color: 'var(--cyan)',
                    letterSpacing: '0.1em',
                    fontFamily: 'JetBrains Mono, monospace',
                  }}
                >
                  PLATAFORMAS
                </span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {META_PLATFORMS.map((platform) => {
                    const isSelected = adset.platforms.includes(platform);
                    return (
                      <label
                        key={platform}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          cursor: 'pointer',
                          padding: '4px 10px',
                          borderRadius: 5,
                          border: isSelected
                            ? '1px solid var(--cyan)'
                            : '1px solid color-mix(in srgb, var(--fg) 10%, transparent)',
                          background: isSelected ? 'color-mix(in srgb, var(--cyan) 12%, transparent)' : 'transparent',
                          fontSize: '0.74rem',
                          fontWeight: isSelected ? 600 : 400,
                          color: isSelected ? 'var(--cyan)' : 'var(--fg-muted)',
                          userSelect: 'none',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => togglePlatform(platform)}
                          style={{ width: 12, height: 12, accentColor: 'var(--cyan)', cursor: 'pointer' }}
                        />
                        {platform}
                      </label>
                    );
                  })}
                </div>
                {adset.platforms.length === 0 && (
                  <span style={{ fontSize: '0.66rem', color: 'var(--fg-muted)', fontStyle: 'italic' }}>
                    Selecciona al menos una plataforma
                  </span>
                )}
              </div>

              {/* Exclusions */}
              <div
                style={{
                  ...FIELD_STYLE,
                  borderLeft: '3px solid var(--warning)',
                  paddingLeft: 10,
                }}
              >
                <label style={{ ...LABEL_STYLE, color: 'var(--warning)' }}>🚫 Exclusiones</label>
                <textarea
                  rows={2}
                  value={adset.exclusions}
                  onChange={(e) => set('exclusions', e.target.value)}
                  placeholder="Clientes recientes, audiencias a excluir..."
                  style={{
                    ...TEXTAREA_STYLE,
                    fontSize: '0.78rem',
                    borderColor: 'color-mix(in srgb, var(--warning) 20%, transparent)',
                  }}
                />
              </div>

              {/* Adset-level notes */}
              <div
                style={{
                  ...FIELD_STYLE,
                  borderLeft: '3px solid var(--cyan)',
                  paddingLeft: 10,
                }}
              >
                <label style={{ ...LABEL_STYLE, color: 'var(--cyan)' }}>📋 Notas del conjunto</label>
                <textarea
                  rows={2}
                  value={adset.notes}
                  onChange={(e) => set('notes', e.target.value)}
                  placeholder="Indicaciones estratégicas para este conjunto de anuncios..."
                  style={{ ...TEXTAREA_STYLE, fontSize: '0.78rem' }}
                />
              </div>
            </>
          )}

          {/* ── ANUNCIOS TAB ── */}
          {activeTab === 'anuncios' && (
            <>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {adset.ads.map((ad, adIdx) => (
                  <AdBlock
                    key={adIdx}
                    ad={ad}
                    adIdx={adIdx}
                    showMessaging={showMessaging}
                    campaignObjective={campaignObjective}
                    onChange={(updated) => updateAd(adIdx, updated)}
                    onRemove={() => removeAd(adIdx)}
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={() => set('ads', [...adset.ads, emptyAd()])}
                style={{
                  alignSelf: 'flex-start',
                  background: 'transparent',
                  border: '1px solid color-mix(in srgb, var(--cyan) 25%, transparent)',
                  borderRadius: 5,
                  color: 'var(--cyan)',
                  cursor: 'pointer',
                  padding: '2px 7px',
                  fontSize: '0.68rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 3,
                }}
              >
                <Plus size={10} /> Anuncio
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Leads section sub-components ────────────────────────────────────────

const AMBER: React.CSSProperties = { color: 'var(--warning)' };
const AMBER_BORDER: React.CSSProperties = { borderColor: 'color-mix(in srgb, var(--warning) 25%, transparent)' };
const AMBER_SECTION_LABEL: React.CSSProperties = { fontSize: '0.6rem', fontWeight: 700, color: 'var(--warning)', letterSpacing: '0.1em', fontFamily: 'JetBrains Mono, monospace' };

function LeadsSectionHeading({ label }: { label: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '14px 0 10px' }}>
      <span style={AMBER_SECTION_LABEL}>{label}</span>
      <div style={{ flex: 1, height: 1, background: 'color-mix(in srgb, var(--warning) 15%, transparent)' }} />
    </div>
  );
}

// ─── Instant Form Section ─────────────────────────────────────────────────

function LeadsInstantFormSection({
  data,
  onChange,
}: {
  data: LeadsInstantFormState;
  onChange: (updated: LeadsInstantFormState) => void;
}) {
  function set<K extends keyof LeadsInstantFormState>(field: K, value: LeadsInstantFormState[K]) {
    onChange({ ...data, [field]: value });
  }

  function setQuestion(idx: number, updated: LeadsInstantFormQuestionState) {
    onChange({ ...data, questions: data.questions.map((q, i) => (i === idx ? updated : q)) });
  }

  function addCustomQuestion() {
    const newQ: LeadsInstantFormQuestionState = {
      id: `custom_${Date.now()}`,
      field: 'custom',
      label: '',
      questionType: 'short',
      options: ['', ''],
      enabled: true,
    };
    onChange({ ...data, questions: [...data.questions, newQ] });
  }

  function removeQuestion(idx: number) {
    onChange({ ...data, questions: data.questions.filter((_, i) => i !== idx) });
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <LeadsSectionHeading label="CONFIGURACIÓN DEL FORMULARIO" />
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <div style={FIELD_STYLE}>
          <label style={LABEL_STYLE}>Nombre del formulario</label>
          <input value={data.formName} onChange={(e) => set('formName', e.target.value)} placeholder="Formulario leads abril" style={INPUT_STYLE} />
        </div>
        <div style={FIELD_STYLE}>
          <label style={LABEL_STYLE}>Tipo de formulario</label>
          <select value={data.formType} onChange={(e) => set('formType', e.target.value as 'volume' | 'intent')} style={INPUT_STYLE as React.CSSProperties}>
            <option value="volume">Más volumen — mayor cantidad de leads</option>
            <option value="intent">Mayor intención — leads más calificados</option>
          </select>
        </div>
      </div>

      <LeadsSectionHeading label="INTRODUCCIÓN" />
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <div style={FIELD_STYLE}>
          <label style={LABEL_STYLE}>Título del formulario <span style={{ color: 'var(--fg-muted)' }}>(máx 60)</span></label>
          <input value={data.introTitle} onChange={(e) => set('introTitle', e.target.value)} maxLength={60} placeholder="¿Te interesa nuestro servicio?" style={INPUT_STYLE} />
        </div>
        <div style={FIELD_STYLE}>
          <label style={LABEL_STYLE}>Imagen de portada (URL o descripción)</label>
          <input value={data.introCoverImage} onChange={(e) => set('introCoverImage', e.target.value)} placeholder="https://... o descripción visual" style={INPUT_STYLE} />
        </div>
      </div>
      <div style={FIELD_STYLE}>
        <label style={LABEL_STYLE}>Descripción <span style={{ color: 'var(--fg-muted)' }}>(máx 80)</span></label>
        <textarea rows={2} value={data.introDescription} onChange={(e) => set('introDescription', e.target.value)} maxLength={80} placeholder="Completa el formulario y nos ponemos en contacto..." style={{ ...TEXTAREA_STYLE, fontSize: '0.78rem' }} />
      </div>

      <LeadsSectionHeading label="PREGUNTAS" />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {data.questions.map((q, idx) => (
          <div key={q.id} style={{ padding: '8px 10px', borderRadius: 6, border: '1px solid color-mix(in srgb, var(--fg) 6%, transparent)', background: 'color-mix(in srgb, var(--fg) 2%, transparent)', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', flex: 1 }}>
                <input
                  type="checkbox"
                  checked={q.enabled}
                  onChange={(e) => setQuestion(idx, { ...q, enabled: e.target.checked })}
                  style={{ width: 13, height: 13, accentColor: 'var(--warning)', cursor: 'pointer' }}
                />
                {q.field === 'custom' ? (
                  <input
                    value={q.label}
                    onChange={(e) => setQuestion(idx, { ...q, label: e.target.value })}
                    placeholder="Texto de la pregunta..."
                    style={{ ...INPUT_STYLE, fontSize: '0.78rem', flex: 1, padding: '3px 8px' }}
                  />
                ) : (
                  <span style={{ fontSize: '0.78rem', color: q.enabled ? 'var(--fg)' : 'var(--fg-muted)' }}>{q.label}</span>
                )}
              </label>
              {q.field === 'custom' && (
                <>
                  <select value={q.questionType} onChange={(e) => setQuestion(idx, { ...q, questionType: e.target.value as LeadsInstantFormQuestionState['questionType'] })} style={{ ...SELECT_COMPACT, fontSize: '0.7rem' }}>
                    <option value="short">Respuesta corta</option>
                    <option value="multiple">Opción múltiple</option>
                    <option value="conditional">Condicional</option>
                  </select>
                  <button type="button" onClick={() => removeQuestion(idx)} style={{ background: 'transparent', border: 'none', color: 'var(--danger)', cursor: 'pointer', padding: 2, lineHeight: 1 }}>
                    <Trash2 size={11} />
                  </button>
                </>
              )}
            </div>
            {q.field === 'custom' && q.questionType === 'multiple' && (
              <div style={{ paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 4 }}>
                {q.options.slice(0, 5).map((opt, oi) => (
                  <div key={oi} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <input
                      value={opt}
                      onChange={(e) => {
                        const opts = [...q.options];
                        opts[oi] = e.target.value;
                        setQuestion(idx, { ...q, options: opts });
                      }}
                      placeholder={`Opción ${oi + 1}`}
                      style={{ ...INPUT_STYLE, fontSize: '0.75rem', flex: 1, padding: '3px 8px' }}
                    />
                    {q.options.length > 2 && (
                      <button type="button" onClick={() => setQuestion(idx, { ...q, options: q.options.filter((_, i) => i !== oi) })} style={{ background: 'transparent', border: 'none', color: 'var(--fg-muted)', cursor: 'pointer', padding: 0 }}>
                        <Trash2 size={10} />
                      </button>
                    )}
                  </div>
                ))}
                {q.options.length < 5 && (
                  <button type="button" onClick={() => setQuestion(idx, { ...q, options: [...q.options, ''] })} style={{ alignSelf: 'flex-start', background: 'transparent', border: '1px solid color-mix(in srgb, var(--fg) 10%, transparent)', borderRadius: 4, color: 'var(--fg-muted)', cursor: 'pointer', padding: '2px 8px', fontSize: '0.66rem', display: 'flex', alignItems: 'center', gap: 3 }}>
                    <Plus size={9} /> opción
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
        <button type="button" onClick={addCustomQuestion} style={{ alignSelf: 'flex-start', background: 'transparent', border: '1px dashed color-mix(in srgb, var(--warning) 30%, transparent)', borderRadius: 5, color: 'var(--warning)', cursor: 'pointer', padding: '3px 10px', fontSize: '0.68rem', display: 'flex', alignItems: 'center', gap: 4 }}>
          <Plus size={10} /> Agregar pregunta
        </button>
      </div>

      <LeadsSectionHeading label="POLÍTICA DE PRIVACIDAD" />
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <div style={FIELD_STYLE}>
          <label style={LABEL_STYLE}>URL política de privacidad</label>
          <input value={data.privacyUrl} onChange={(e) => set('privacyUrl', e.target.value)} placeholder="https://tusitio.com/privacidad" style={INPUT_STYLE} />
        </div>
        <div style={FIELD_STYLE}>
          <label style={LABEL_STYLE}>Texto del disclaimer</label>
          <textarea rows={2} value={data.privacyDisclaimer} onChange={(e) => set('privacyDisclaimer', e.target.value)} style={{ ...TEXTAREA_STYLE, fontSize: '0.74rem' }} />
        </div>
      </div>

      <LeadsSectionHeading label="PANTALLA DE AGRADECIMIENTO" />
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <div style={FIELD_STYLE}>
          <label style={LABEL_STYLE}>Título</label>
          <input value={data.thankYouTitle} onChange={(e) => set('thankYouTitle', e.target.value)} placeholder="¡Gracias! Nos pondremos en contacto pronto." style={INPUT_STYLE} />
        </div>
        <div style={FIELD_STYLE}>
          <label style={LABEL_STYLE}>Botón de acción</label>
          <select value={data.thankYouButton} onChange={(e) => set('thankYouButton', e.target.value as LeadsInstantFormState['thankYouButton'])} style={INPUT_STYLE as React.CSSProperties}>
            <option value="whatsapp">Ir a WhatsApp</option>
            <option value="website">Ver sitio web</option>
            <option value="download">Descargar</option>
            <option value="none">Sin botón</option>
          </select>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <div style={FIELD_STYLE}>
          <label style={LABEL_STYLE}>Descripción</label>
          <textarea rows={2} value={data.thankYouDescription} onChange={(e) => set('thankYouDescription', e.target.value)} placeholder="Revisaremos tu solicitud en breve..." style={{ ...TEXTAREA_STYLE, fontSize: '0.78rem' }} />
        </div>
        {data.thankYouButton !== 'none' && (
          <div style={FIELD_STYLE}>
            <label style={LABEL_STYLE}>URL / Número del botón</label>
            <input value={data.thankYouButtonUrl} onChange={(e) => set('thankYouButtonUrl', e.target.value)} placeholder={data.thankYouButton === 'whatsapp' ? '+57 300 000 0000' : 'https://...'} style={INPUT_STYLE} />
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Messages Section ─────────────────────────────────────────────────────

function LeadsMessagesSection({
  data,
  onChange,
}: {
  data: LeadsMessagesState;
  onChange: (updated: LeadsMessagesState) => void;
}) {
  function set<K extends keyof LeadsMessagesState>(field: K, value: LeadsMessagesState[K]) {
    onChange({ ...data, [field]: value });
  }

  function togglePlatform(p: string) {
    const next = data.platforms.includes(p) ? data.platforms.filter((x) => x !== p) : [...data.platforms, p];
    set('platforms', next);
  }

  function setQuestion(idx: number, val: string) {
    const next = [...data.questions];
    next[idx] = val;
    set('questions', next);
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <LeadsSectionHeading label="CONFIGURACIÓN DE MENSAJES" />

      <div style={FIELD_STYLE}>
        <label style={LABEL_STYLE}>Plataforma destino</label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {['WhatsApp', 'Instagram Direct', 'Messenger'].map((p) => {
            const isSelected = data.platforms.includes(p);
            return (
              <label key={p} style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', padding: '4px 10px', borderRadius: 5, border: isSelected ? '1px solid var(--warning)' : '1px solid color-mix(in srgb, var(--fg) 10%, transparent)', background: isSelected ? 'color-mix(in srgb, var(--warning) 12%, transparent)' : 'transparent', fontSize: '0.74rem', fontWeight: isSelected ? 600 : 400, color: isSelected ? 'var(--warning)' : 'var(--fg-muted)', userSelect: 'none' }}>
                <input type="checkbox" checked={isSelected} onChange={() => togglePlatform(p)} style={{ width: 12, height: 12, accentColor: 'var(--warning)', cursor: 'pointer' }} />
                {p}
              </label>
            );
          })}
        </div>
      </div>

      {data.platforms.includes('WhatsApp') && (
        <div style={FIELD_STYLE}>
          <label style={LABEL_STYLE}>Número de WhatsApp (+57...)</label>
          <input value={data.whatsappNumber} onChange={(e) => set('whatsappNumber', e.target.value)} placeholder="+57 300 000 0000" style={INPUT_STYLE} />
        </div>
      )}

      <div style={FIELD_STYLE}>
        <label style={LABEL_STYLE}>Saludo inicial automático</label>
        <textarea rows={2} value={data.greeting} onChange={(e) => set('greeting', e.target.value)} style={{ ...TEXTAREA_STYLE, fontSize: '0.78rem', ...AMBER_BORDER }} />
      </div>

      <LeadsSectionHeading label="PREGUNTAS AUTOMATIZADAS (hasta 5)" />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
        {data.questions.map((q, idx) => (
          <input key={idx} value={q} onChange={(e) => setQuestion(idx, e.target.value)} placeholder={`Opción ${idx + 1} — ej: ¿Cuál es tu presupuesto?`} style={{ ...INPUT_STYLE, fontSize: '0.78rem' }} />
        ))}
        {data.questions.length < 5 && (
          <button type="button" onClick={() => set('questions', [...data.questions, ''])} style={{ alignSelf: 'flex-start', background: 'transparent', border: '1px dashed color-mix(in srgb, var(--warning) 30%, transparent)', borderRadius: 5, color: 'var(--warning)', cursor: 'pointer', padding: '3px 10px', fontSize: '0.68rem', display: 'flex', alignItems: 'center', gap: 4 }}>
            <Plus size={10} /> Agregar opción
          </button>
        )}
      </div>
    </div>
  );
}

// ─── Landing Section ──────────────────────────────────────────────────────

function LeadsLandingSection({
  data,
  onChange,
}: {
  data: LeadsLandingState;
  onChange: (updated: LeadsLandingState) => void;
}) {
  function set<K extends keyof LeadsLandingState>(field: K, value: LeadsLandingState[K]) {
    onChange({ ...data, [field]: value });
  }

  function toggleFormField(f: string) {
    const next = data.formFields.includes(f) ? data.formFields.filter((x) => x !== f) : [...data.formFields, f];
    set('formFields', next);
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <LeadsSectionHeading label="ESTRUCTURA DE LA LANDING" />
      <div style={FIELD_STYLE}>
        <label style={LABEL_STYLE}>URL de la landing</label>
        <input value={data.landingUrl} onChange={(e) => set('landingUrl', e.target.value)} placeholder="https://tusitio.com/landing" style={INPUT_STYLE} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <div style={FIELD_STYLE}>
          <label style={LABEL_STYLE}>Headline principal</label>
          <input value={data.headline} onChange={(e) => set('headline', e.target.value)} placeholder="Transforma tu negocio hoy" style={INPUT_STYLE} />
        </div>
        <div style={FIELD_STYLE}>
          <label style={LABEL_STYLE}>Subheadline</label>
          <input value={data.subheadline} onChange={(e) => set('subheadline', e.target.value)} placeholder="Sin compromisos, consulta gratis" style={INPUT_STYLE} />
        </div>
      </div>
      <div style={FIELD_STYLE}>
        <label style={LABEL_STYLE}>Oferta / Propuesta de valor</label>
        <textarea rows={2} value={data.valueProposition} onChange={(e) => set('valueProposition', e.target.value)} placeholder="Describe qué ofreces y por qué es único..." style={{ ...TEXTAREA_STYLE, fontSize: '0.78rem', ...AMBER_BORDER }} />
      </div>
      <div style={FIELD_STYLE}>
        <label style={LABEL_STYLE}>Beneficios clave (hasta 4)</label>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {data.benefits.slice(0, 4).map((b, i) => (
            <input key={i} value={b} onChange={(e) => { const next = [...data.benefits]; next[i] = e.target.value; set('benefits', next); }} placeholder={`Beneficio ${i + 1}`} style={{ ...INPUT_STYLE, fontSize: '0.78rem' }} />
          ))}
        </div>
      </div>
      <div style={FIELD_STYLE}>
        <label style={LABEL_STYLE}>Prueba social (testimonios, número de clientes)</label>
        <textarea rows={2} value={data.socialProof} onChange={(e) => set('socialProof', e.target.value)} placeholder="Más de 500 clientes satisfechos..." style={{ ...TEXTAREA_STYLE, fontSize: '0.78rem' }} />
      </div>
      <div style={FIELD_STYLE}>
        <label style={LABEL_STYLE}>CTA principal</label>
        <input value={data.cta} onChange={(e) => set('cta', e.target.value)} placeholder="Quiero mi presupuesto gratis" style={INPUT_STYLE} />
      </div>

      <LeadsSectionHeading label="FORMULARIO WEB — CAMPOS A PEDIR" />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {LEADS_FORM_FIELDS.map((f) => {
          const isSelected = data.formFields.includes(f);
          return (
            <label key={f} style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', padding: '4px 10px', borderRadius: 5, border: isSelected ? '1px solid var(--warning)' : '1px solid color-mix(in srgb, var(--fg) 10%, transparent)', background: isSelected ? 'color-mix(in srgb, var(--warning) 12%, transparent)' : 'transparent', fontSize: '0.74rem', fontWeight: isSelected ? 600 : 400, color: isSelected ? 'var(--warning)' : 'var(--fg-muted)', userSelect: 'none' }}>
              <input type="checkbox" checked={isSelected} onChange={() => toggleFormField(f)} style={{ width: 12, height: 12, accentColor: 'var(--warning)', cursor: 'pointer' }} />
              {f}
            </label>
          );
        })}
      </div>
    </div>
  );
}

// ─── Post-lead Section ────────────────────────────────────────────────────

function LeadsPostLeadSection({
  data,
  onChange,
}: {
  data: LeadsPostLeadState;
  onChange: (updated: LeadsPostLeadState) => void;
}) {
  function set<K extends keyof LeadsPostLeadState>(field: K, value: LeadsPostLeadState[K]) {
    onChange({ ...data, [field]: value });
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <LeadsSectionHeading label="FLUJO POST-LEAD" />
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <div style={FIELD_STYLE}>
          <label style={LABEL_STYLE}>Canal de contacto post-lead</label>
          <select value={data.contactChannel} onChange={(e) => set('contactChannel', e.target.value)} style={INPUT_STYLE as React.CSSProperties}>
            {LEADS_CONTACT_CHANNELS.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        </div>
        <div style={FIELD_STYLE}>
          <label style={LABEL_STYLE}>Tiempo ideal de respuesta</label>
          <select value={data.responseTime} onChange={(e) => set('responseTime', e.target.value)} style={INPUT_STYLE as React.CSSProperties}>
            {LEADS_RESPONSE_TIMES.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        </div>
      </div>
      <div style={FIELD_STYLE}>
        <label style={LABEL_STYLE}>Responsable de seguimiento</label>
        <input value={data.responsible} onChange={(e) => set('responsible', e.target.value)} placeholder="Nombre del encargado" style={INPUT_STYLE} />
      </div>
      <div style={FIELD_STYLE}>
        <label style={LABEL_STYLE}>Mensaje de seguimiento automático</label>
        <textarea rows={3} value={data.followUpMessage} onChange={(e) => set('followUpMessage', e.target.value)} placeholder="Hola [Nombre], vi que dejaste tus datos en nuestro anuncio..." style={{ ...TEXTAREA_STYLE, fontSize: '0.78rem', ...AMBER_BORDER }} />
      </div>
    </div>
  );
}

// ─── Metrics Section ──────────────────────────────────────────────────────

function LeadsMetricsSection({
  data,
  onChange,
}: {
  data: LeadsMetricsState;
  onChange: (updated: LeadsMetricsState) => void;
}) {
  function set<K extends keyof LeadsMetricsState>(field: K, value: LeadsMetricsState[K]) {
    onChange({ ...data, [field]: value });
  }

  function toggleKpi(kpi: string) {
    const next = data.kpiChecklist.includes(kpi) ? data.kpiChecklist.filter((x) => x !== kpi) : [...data.kpiChecklist, kpi];
    set('kpiChecklist', next);
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <LeadsSectionHeading label="MÉTRICAS OBJETIVO" />
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
        <div style={FIELD_STYLE}>
          <label style={LABEL_STYLE}>CPL esperado (COP)</label>
          <input type="number" min="0" value={data.expectedCpl} onChange={(e) => set('expectedCpl', e.target.value)} placeholder="50000" style={INPUT_STYLE} />
        </div>
        <div style={FIELD_STYLE}>
          <label style={LABEL_STYLE}>CTR esperado</label>
          <input value={data.expectedCtr} onChange={(e) => set('expectedCtr', e.target.value)} placeholder="2% - 4%" style={INPUT_STYLE} />
        </div>
        <div style={FIELD_STYLE}>
          <label style={LABEL_STYLE}>Meta de leads / mes</label>
          <input type="number" min="0" value={data.monthlyLeadsGoal} onChange={(e) => set('monthlyLeadsGoal', e.target.value)} placeholder="100" style={INPUT_STYLE} />
        </div>
      </div>

      <div style={FIELD_STYLE}>
        <label style={LABEL_STYLE}>Métricas clave a revisar</label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {LEADS_KPI_ALL.map((kpi) => {
            const isSelected = data.kpiChecklist.includes(kpi);
            return (
              <label key={kpi} style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', padding: '4px 10px', borderRadius: 5, border: isSelected ? '1px solid var(--warning)' : '1px solid color-mix(in srgb, var(--fg) 10%, transparent)', background: isSelected ? 'color-mix(in srgb, var(--warning) 12%, transparent)' : 'transparent', fontSize: '0.72rem', fontWeight: isSelected ? 600 : 400, color: isSelected ? 'var(--warning)' : 'var(--fg-muted)', userSelect: 'none' }}>
                <input type="checkbox" checked={isSelected} onChange={() => toggleKpi(kpi)} style={{ width: 12, height: 12, accentColor: 'var(--warning)', cursor: 'pointer' }} />
                {kpi}
              </label>
            );
          })}
        </div>
      </div>

      <div style={FIELD_STYLE}>
        <label style={LABEL_STYLE}>Criterio de escalado</label>
        <textarea rows={2} value={data.scalingCriteria} onChange={(e) => set('scalingCriteria', e.target.value)} placeholder="Si CPL < $X y tasa de conversión > Y%, escalar presupuesto" style={{ ...TEXTAREA_STYLE, fontSize: '0.78rem', ...AMBER_BORDER }} />
      </div>
      <div style={FIELD_STYLE}>
        <label style={LABEL_STYLE}>Criterio de pausa</label>
        <textarea rows={2} value={data.pauseCriteria} onChange={(e) => set('pauseCriteria', e.target.value)} placeholder="Si CPL > $X por 3 días consecutivos, pausar y revisar creativo" style={{ ...TEXTAREA_STYLE, fontSize: '0.78rem', borderColor: 'rgba(239,68,68,0.25)' }} />
      </div>
    </div>
  );
}

// ─── Campaign block (Level 1) ─────────────────────────────────────────────

function campTabStyle(isActive: boolean): React.CSSProperties {
  return {
    padding: '4px 12px',
    fontSize: '0.68rem',
    fontWeight: 700,
    letterSpacing: '0.06em',
    border: isActive
      ? '1px solid var(--cyan)'
      : '1px solid color-mix(in srgb, var(--fg) 8%, transparent)',
    borderRadius: 5,
    background: isActive ? 'color-mix(in srgb, var(--cyan) 15%, transparent)' : 'transparent',
    color: isActive ? 'var(--cyan)' : 'var(--fg-muted)',
    cursor: 'pointer',
    fontFamily: 'JetBrains Mono, monospace',
  };
}

function CampaignBlock({
  campaign,
  campIdx,
  onChange,
  onRemove,
}: {
  campaign: CampaignFormState;
  campIdx: number;
  onChange: (updated: CampaignFormState) => void;
  onRemove: () => void;
}) {
  const [activeTab, setActiveTab] = useState<'campaign' | 'adsets' | 'leads'>('campaign');
  const isLeadsCampaign = campaign.objective === 'Clientes Potenciales';

  function set<K extends keyof CampaignFormState>(field: K, value: CampaignFormState[K]) {
    onChange({ ...campaign, [field]: value });
  }

  function setSalesLocation(loc: string) {
    onChange({
      ...campaign,
      salesConversionLocation: loc,
      adsets: campaign.adsets.map((a) => ({ ...a, optimizationGoal: '' })),
    });
  }

  function updateAdSet(adsetIdx: number, updated: AdSetFormState) {
    onChange({
      ...campaign,
      adsets: campaign.adsets.map((a, i) => (i === adsetIdx ? updated : a)),
    });
  }

  function removeAdSet(adsetIdx: number) {
    onChange({ ...campaign, adsets: campaign.adsets.filter((_, i) => i !== adsetIdx) });
  }

  const totalAds = campaign.adsets.reduce((sum, a) => sum + a.ads.length, 0);
  const objColor = CAMPAIGN_OBJ_COLORS[campaign.objective] ?? 'var(--fg-2)';

  return (
    <div
      style={{
        padding: '14px',
        borderRadius: 10,
        border: '1px solid color-mix(in srgb, var(--cyan) 15%, transparent)',
        background: 'rgba(0,255,255,0.02)',
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
      }}
    >
      {/* Campaign header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div
            style={{
              width: 6,
              height: 6,
              borderRadius: '50%',
              background: objColor,
              flexShrink: 0,
            }}
          />
          <span
            style={{
              fontSize: '0.62rem',
              fontWeight: 700,
              color: 'var(--cyan)',
              fontFamily: 'JetBrains Mono, monospace',
              letterSpacing: '0.1em',
            }}
          >
            {campaign.name.trim() || `CAMPAÑA ${campIdx + 1}`}
          </span>
          {campaign.objective && (
            <span style={{ fontSize: '0.6rem', color: objColor, fontFamily: 'JetBrains Mono' }}>
              · {campaign.objective}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onRemove}
          style={{
            background: 'transparent',
            border: 'none',
            color: 'var(--danger)',
            cursor: 'pointer',
            padding: 2,
            lineHeight: 1,
          }}
        >
          <Trash2 size={14} />
        </button>
      </div>

      {/* Wizard step tabs */}
      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <button
          type="button"
          onClick={() => setActiveTab('campaign')}
          style={campTabStyle(activeTab === 'campaign')}
        >
          ① CAMPAÑA
        </button>
        <span style={{ color: 'var(--fg-muted)', fontSize: '0.7rem' }}>→</span>
        <button
          type="button"
          onClick={() => setActiveTab('adsets')}
          style={campTabStyle(activeTab === 'adsets')}
        >
          ② CONJUNTOS ({campaign.adsets.length}) · ANUNCIOS ({totalAds})
        </button>
        {isLeadsCampaign && (
          <>
            <span style={{ color: 'var(--fg-muted)', fontSize: '0.7rem' }}>→</span>
            <button
              type="button"
              onClick={() => setActiveTab('leads')}
              style={{
                ...campTabStyle(activeTab === 'leads'),
                borderColor: activeTab === 'leads' ? 'var(--warning)' : undefined,
                background: activeTab === 'leads' ? 'color-mix(in srgb, var(--warning) 12%, transparent)' : undefined,
                color: activeTab === 'leads' ? 'var(--warning)' : undefined,
              }}
            >
              ③ LEADS
            </button>
          </>
        )}
      </div>

      {/* ── CAMPAÑA TAB ── */}
      {activeTab === 'campaign' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div style={FIELD_STYLE}>
              <label style={LABEL_STYLE}>Nombre *</label>
              <input
                value={campaign.name}
                onChange={(e) => set('name', e.target.value)}
                placeholder="Campaña reconocimiento abril"
                style={INPUT_STYLE}
              />
            </div>
            <div style={FIELD_STYLE}>
              <label style={LABEL_STYLE}>Objetivo de campaña</label>
              <select
                value={campaign.objective}
                onChange={(e) => set('objective', e.target.value)}
                style={INPUT_STYLE as React.CSSProperties}
              >
                {OBJECTIVES.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end' }}>
            <div style={{ ...FIELD_STYLE, flex: 1 }}>
              <label style={LABEL_STYLE}>Presupuesto COP</label>
              <input
                type="number"
                min="0"
                value={campaign.budget}
                onChange={(e) => set('budget', e.target.value)}
                placeholder="5000000"
                style={INPUT_STYLE}
              />
            </div>
            <div style={FIELD_STYLE}>
              <label style={LABEL_STYLE}>Tipo de presupuesto</label>
              <PillToggle
                options={['CBO', 'ABO']}
                active={campaign.budgetType}
                onToggle={(v) => set('budgetType', v as 'ABO' | 'CBO')}
              />
            </div>
          </div>

          <p
            style={{
              fontSize: '0.72rem',
              color:
                campaign.budgetType === 'ABO'
                  ? 'var(--warning)'
                  : 'var(--fg-muted)',
              margin: 0,
              fontStyle: 'italic',
            }}
          >
            {campaign.budgetType === 'CBO'
              ? 'CBO: Meta optimiza el presupuesto entre todos los conjuntos automáticamente.'
              : 'ABO: Define el presupuesto individualmente en cada conjunto de anuncios.'}
          </p>

          {/* Ventas: Ubicación de conversión (grouped, campaign level) */}
          {campaign.objective === 'Ventas' && (
            <div style={FIELD_STYLE}>
              <label style={{ ...LABEL_STYLE, display: 'flex', alignItems: 'center', gap: 6 }}>
                Ubicación de la conversión
                <span title="Define dónde quieres que ocurra la conversión. Afecta las opciones de optimización disponibles en el conjunto de anuncios." style={{ cursor: 'help', color: 'var(--fg-muted)', fontSize: '0.65rem' }}>(?)</span>
              </label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {/* Grupo: Varias */}
                <div style={{ padding: '8px 10px', borderRadius: 7, border: '1px solid color-mix(in srgb, var(--fg) 7%, transparent)', background: 'color-mix(in srgb, var(--fg) 2%, transparent)' }}>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginBottom: 6 }}>
                    <span style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--success)', fontFamily: 'JetBrains Mono, monospace' }}>Varias</span>
                    <span style={{ fontSize: '0.63rem', color: 'var(--fg-muted)' }}>Dirige personas al lugar más probable de conversión</span>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                    {VENTAS_CONV_LOC_MULTIPLE.map((loc) => {
                      const isActive = campaign.salesConversionLocation === loc;
                      return (
                        <button key={loc} type="button" onClick={() => setSalesLocation(loc)}
                          style={{ padding: '3px 10px', borderRadius: 5, fontSize: '0.72rem', cursor: 'pointer', fontWeight: isActive ? 600 : 400, border: isActive ? '1px solid var(--success)' : '1px solid color-mix(in srgb, var(--fg) 10%, transparent)', background: isActive ? 'color-mix(in srgb, var(--success) 15%, transparent)' : 'transparent', color: isActive ? 'var(--success)' : 'var(--fg-muted)' }}>
                          {loc}
                        </button>
                      );
                    })}
                  </div>
                </div>
                {/* Grupo: Única */}
                <div style={{ padding: '8px 10px', borderRadius: 7, border: '1px solid color-mix(in srgb, var(--fg) 7%, transparent)', background: 'color-mix(in srgb, var(--fg) 2%, transparent)' }}>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginBottom: 6 }}>
                    <span style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--success)', fontFamily: 'JetBrains Mono, monospace' }}>Única</span>
                    <span style={{ fontSize: '0.63rem', color: 'var(--fg-muted)' }}>Envía personas a una ubicación específica</span>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                    {VENTAS_CONV_LOC_SINGLE.map((loc) => {
                      const isActive = campaign.salesConversionLocation === loc;
                      return (
                        <button key={loc} type="button" onClick={() => setSalesLocation(loc)}
                          style={{ padding: '3px 10px', borderRadius: 5, fontSize: '0.72rem', cursor: 'pointer', fontWeight: isActive ? 600 : 400, border: isActive ? '1px solid var(--success)' : '1px solid color-mix(in srgb, var(--fg) 10%, transparent)', background: isActive ? 'color-mix(in srgb, var(--success) 15%, transparent)' : 'transparent', color: isActive ? 'var(--success)' : 'var(--fg-muted)' }}>
                          {loc}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── CONJUNTOS TAB ── */}
      {activeTab === 'adsets' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {campaign.adsets.map((adset, adsetIdx) => (
            <AdSetBlock
              key={adsetIdx}
              adset={adset}
              adsetIdx={adsetIdx}
              campaignObjective={campaign.objective}
              campaignBudgetType={campaign.budgetType}
              campaignSalesConversionLocation={campaign.salesConversionLocation}
              onChange={(updated) => updateAdSet(adsetIdx, updated)}
              onRemove={() => removeAdSet(adsetIdx)}
            />
          ))}
          <button
            type="button"
            onClick={() => onChange({ ...campaign, adsets: [...campaign.adsets, emptyAdSet()] })}
            style={{
              alignSelf: 'flex-start',
              background: 'transparent',
              border: '1px dashed hsl(215 15% 30%)',
              borderRadius: 7,
              color: 'var(--fg-muted)',
              cursor: 'pointer',
              padding: '5px 12px',
              fontSize: '0.72rem',
              display: 'flex',
              alignItems: 'center',
              gap: 5,
            }}
          >
            <Plus size={11} /> Agregar conjunto de anuncios
          </button>
        </div>
      )}

      {/* ── LEADS TAB ── */}
      {activeTab === 'leads' && isLeadsCampaign && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {/* Conversion location selector */}
          <div style={{ padding: '12px 14px', borderRadius: 8, border: '1px solid color-mix(in srgb, var(--warning) 20%, transparent)', background: 'color-mix(in srgb, var(--warning) 4%, transparent)' }}>
            <div style={FIELD_STYLE}>
              <label style={{ ...LABEL_STYLE, ...AMBER }}>🎯 Ubicación de conversión</label>
              <select
                value={campaign.leadsConversionLocation}
                onChange={(e) => set('leadsConversionLocation', e.target.value)}
                style={{ ...INPUT_STYLE as React.CSSProperties, borderColor: 'color-mix(in srgb, var(--warning) 30%, transparent)' }}
              >
                <option value="">Selecciona dónde ocurre la conversión...</option>
                {LEADS_CONVERSION_LOCATIONS.map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            </div>
          </div>

          {/* Conditional section: Formulario instantáneo */}
          {campaign.leadsConversionLocation === '📋 Formulario instantáneo' && (
            <div style={{ padding: '12px 14px', borderRadius: 8, border: '1px solid color-mix(in srgb, var(--warning) 15%, transparent)', background: 'color-mix(in srgb, var(--fg) 1%, transparent)' }}>
              <LeadsInstantFormSection
                data={campaign.leadsInstantForm}
                onChange={(updated) => set('leadsInstantForm', updated)}
              />
            </div>
          )}

          {/* Conditional section: Mensajes */}
          {campaign.leadsConversionLocation === '💬 Mensajes (WhatsApp / Messenger / Instagram)' && (
            <div style={{ padding: '12px 14px', borderRadius: 8, border: '1px solid color-mix(in srgb, var(--warning) 15%, transparent)', background: 'color-mix(in srgb, var(--fg) 1%, transparent)' }}>
              <LeadsMessagesSection
                data={campaign.leadsMessages}
                onChange={(updated) => set('leadsMessages', updated)}
              />
            </div>
          )}

          {/* Conditional section: Sitio web */}
          {campaign.leadsConversionLocation === '🌐 Sitio web (Landing Page)' && (
            <div style={{ padding: '12px 14px', borderRadius: 8, border: '1px solid color-mix(in srgb, var(--warning) 15%, transparent)', background: 'color-mix(in srgb, var(--fg) 1%, transparent)' }}>
              <LeadsLandingSection
                data={campaign.leadsLanding}
                onChange={(updated) => set('leadsLanding', updated)}
              />
            </div>
          )}

          {/* Always: Post-lead + Metrics */}
          <div style={{ padding: '12px 14px', borderRadius: 8, border: '1px solid color-mix(in srgb, var(--warning) 10%, transparent)', background: 'color-mix(in srgb, var(--fg) 1%, transparent)' }}>
            <LeadsPostLeadSection
              data={campaign.leadsPostLead}
              onChange={(updated) => set('leadsPostLead', updated)}
            />
          </div>

          <div style={{ padding: '12px 14px', borderRadius: 8, border: '1px solid color-mix(in srgb, var(--warning) 10%, transparent)', background: 'color-mix(in srgb, var(--fg) 1%, transparent)' }}>
            <LeadsMetricsSection
              data={campaign.leadsMetrics}
              onChange={(updated) => set('leadsMetrics', updated)}
            />
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Main modal ───────────────────────────────────────────────────────────

export function StrategyFormModal({
  clients,
  strategy,
  draft,
  defaultClientId,
  saving = false,
  onClose,
  onSubmit,
}: Props) {
  const isEditing = Boolean(strategy);
  const base = draft ?? strategy ?? null;

  const [errorMessage, setErrorMessage] = useState('');
  const [form, setForm] = useState(() => ({
    client_id: base?.client_id ?? defaultClientId ?? '',
    title: base?.title ?? '',
    month: (base?.month ?? `${getCurrentMonthValue()}-01`).slice(0, 7),
    status: base?.status ?? 'pending',
    monthly_budget: base?.monthly_budget?.toString() ?? '',
    notes: base?.notes ?? '',
    ai_summary: base?.ai_summary ?? '',
    optimize_creatives_date: '',
    optimize_adsets_date: '',
    change_summary: '',
  }));

  const [campaigns, setCampaigns] = useState<CampaignFormState[]>(() =>
    toFormCampaigns(base?.campaigns),
  );

  const [showExitConfirm, setShowExitConfirm] = useState(false);
  const [hasDraft, setHasDraft] = useState(() => {
    if (isEditing) return false;
    return Boolean(localStorage.getItem(DRAFT_KEY));
  });

  const hasMountedRef = useRef(false);
  const isDirtyRef = useRef(false);

  // Auto-save draft on every form/campaign change (new strategies only).
  // Images are stripped before saving to avoid QuotaExceededError (crashes the UI).
  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    isDirtyRef.current = true;
    if (!isEditing) {
      try {
        const draftCampaigns = stripImagesForDraft(campaigns);
        localStorage.setItem(DRAFT_KEY, JSON.stringify({ form, campaigns: draftCampaigns }));
      } catch {
        // Ignore storage quota errors — draft is best-effort
      }
    }
  }, [form, campaigns, isEditing]);

  const canSave = useMemo(
    () => Boolean(form.client_id && form.title.trim() && form.month),
    [form.client_id, form.title, form.month],
  );

  function setField(field: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function updateCampaign(idx: number, updated: CampaignFormState) {
    setCampaigns((prev) => prev.map((c, i) => (i === idx ? updated : c)));
  }

  function removeCampaign(idx: number) {
    setCampaigns((prev) => prev.filter((_, i) => i !== idx));
  }

  function handleClose() {
    if (isDirtyRef.current) {
      setShowExitConfirm(true);
      return;
    }
    onClose();
  }

  function confirmClose() {
    if (!isEditing) localStorage.removeItem(DRAFT_KEY);
    onClose();
  }

  function recoverDraft() {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) {
      setHasDraft(false);
      return;
    }
    try {
      const saved = JSON.parse(raw) as { form: typeof form; campaigns: CampaignFormState[] };
      setForm(saved.form);
      setCampaigns(saved.campaigns);
    } catch {
      // ignore parse errors
    }
    setHasDraft(false);
  }

  function discardDraft() {
    localStorage.removeItem(DRAFT_KEY);
    setHasDraft(false);
  }

  async function handleSubmit() {
    if (!canSave) return;
    setErrorMessage('');

    const builtCampaigns = fromFormCampaigns(campaigns);
    console.log('[StrategyFormModal] PAYLOAD COMPLETO:', JSON.stringify({
      client_id: form.client_id,
      title: form.title.trim(),
      month: `${form.month}-01`,
      status: form.status,
      campaigns: builtCampaigns,
      campaigns_count: builtCampaigns.length,
      adsets_per_campaign: builtCampaigns.map((c) => ({
        campaign: c.name,
        adsets: c.adsets?.length ?? 0,
      })),
    }, null, 2));

    const result = await onSubmit(
      {
        client_id: form.client_id,
        title: form.title.trim(),
        month: `${form.month}-01`,
        status: form.status as StrategyInput['status'],
        monthly_budget: form.monthly_budget ? Number(form.monthly_budget) || 0 : null,
        responsible_id: strategy?.responsible_id ?? draft?.responsible_id ?? null,
        created_by: strategy?.created_by ?? draft?.created_by ?? null,
        campaigns_new: strategy?.campaigns_new ?? draft?.campaigns_new ?? [],
        campaigns_off: strategy?.campaigns_off ?? draft?.campaigns_off ?? [],
        campaigns_optimize: strategy?.campaigns_optimize ?? draft?.campaigns_optimize ?? [],
        segmentation: strategy?.segmentation ?? draft?.segmentation ?? {},
        creatives: strategy?.creatives ?? draft?.creatives ?? [],
        drive_links: strategy?.drive_links ?? draft?.drive_links ?? [],
        notes: form.notes.trim(),
        ai_summary: form.ai_summary,
        ai_checklist: strategy?.ai_checklist ?? draft?.ai_checklist ?? [],
        ai_diff: strategy?.ai_diff ?? draft?.ai_diff ?? null,
        raw_input: strategy?.raw_input ?? draft?.raw_input ?? null,
        campaigns: builtCampaigns,
        latest_version:
          strategy?.latest_version ?? strategy?.version ?? draft?.latest_version ?? 1,
      },
      {
        changeSummary: form.change_summary.trim() || null,
        optimizeCreativesDate: form.optimize_creatives_date || undefined,
        optimizeAdsetsDate: form.optimize_adsets_date || undefined,
      },
    );

    if (result.error) {
      setErrorMessage(result.error);
      return;
    }
    if (!isEditing) localStorage.removeItem(DRAFT_KEY);
    onClose();
  }

  return (
    <div className="modal-overlay" onClick={handleClose}>
      <div
        className="modal-box modal-large"
        onClick={(event) => event.stopPropagation()}
        style={{
          background: 'hsl(220,22%,7%)',
          border: '1px solid color-mix(in srgb, var(--cyan) 15%, transparent)',
          boxShadow: '0 0 40px color-mix(in srgb, var(--cyan) 6%, transparent), 0 24px 80px rgba(0,0,0,0.6)',
          position: 'relative',
        }}
      >
        {/* Exit confirmation overlay */}
        {showExitConfirm && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              borderRadius: 'inherit',
              background: 'rgba(0,0,0,0.82)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 10,
            }}
          >
            <div
              style={{
                background: 'hsl(220,22%,10%)',
                border: '1px solid color-mix(in srgb, var(--danger) 30%, transparent)',
                borderRadius: 10,
                padding: '24px 28px',
                maxWidth: 320,
                textAlign: 'center',
                display: 'flex',
                flexDirection: 'column',
                gap: 16,
              }}
            >
              <p style={{ fontSize: '0.88rem', color: 'var(--fg)', margin: 0 }}>
                Tienes cambios sin guardar.
                <br />
                ¿Descartar y salir?
              </p>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => setShowExitConfirm(false)}
                >
                  Seguir editando
                </button>
                <button
                  type="button"
                  onClick={confirmClose}
                  style={{
                    padding: '7px 18px',
                    borderRadius: 7,
                    border: 'none',
                    background: 'var(--danger)',
                    color: '#fff',
                    fontWeight: 600,
                    fontSize: '0.8rem',
                    cursor: 'pointer',
                  }}
                >
                  Descartar y salir
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Header */}
        <div
          className="modal-header"
          style={{
            borderBottom: '1px solid color-mix(in srgb, var(--cyan) 12%, transparent)',
            background: 'color-mix(in srgb, var(--cyan) 4%, transparent)',
          }}
        >
          <div>
            <h2 className="modal-title" style={{ color: 'var(--cyan)' }}>
              {isEditing ? 'Editar estrategia' : 'Nueva estrategia'}
            </h2>
            <p className="modal-subtitle" style={{ color: 'var(--fg-muted)' }}>
              Estructura operativa · Growth Strategy
            </p>
          </div>
          <button className="modal-close" onClick={handleClose}>
            ✕
          </button>
        </div>

        <div className="modal-body modal-scroll">

          {/* Draft recovery banner */}
          {hasDraft && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '10px 14px',
                borderRadius: 8,
                background: 'color-mix(in srgb, var(--cyan) 8%, transparent)',
                border: '1px solid color-mix(in srgb, var(--cyan) 20%, transparent)',
                marginBottom: 4,
                gap: 10,
              }}
            >
              <span style={{ fontSize: '0.8rem', color: 'var(--cyan)' }}>
                📝 Hay un borrador guardado. ¿Recuperarlo?
              </span>
              <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                <button
                  type="button"
                  onClick={recoverDraft}
                  style={{
                    padding: '4px 12px',
                    borderRadius: 5,
                    border: '1px solid var(--cyan)',
                    background: 'color-mix(in srgb, var(--cyan) 15%, transparent)',
                    color: 'var(--cyan)',
                    cursor: 'pointer',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                  }}
                >
                  Recuperar
                </button>
                <button
                  type="button"
                  onClick={discardDraft}
                  style={{
                    padding: '4px 10px',
                    borderRadius: 5,
                    border: '1px solid color-mix(in srgb, var(--fg) 10%, transparent)',
                    background: 'transparent',
                    color: 'var(--fg-muted)',
                    cursor: 'pointer',
                    fontSize: '0.75rem',
                  }}
                >
                  Descartar
                </button>
              </div>
            </div>
          )}

          {/* ── 1: IDENTIFICACIÓN ── */}
          <SectionHeading label="IDENTIFICACIÓN" />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div style={FIELD_STYLE}>
              <label style={LABEL_STYLE}>Cliente *</label>
              <select
                value={form.client_id}
                onChange={(e) => setField('client_id', e.target.value)}
                style={INPUT_STYLE as React.CSSProperties}
              >
                <option value="">Selecciona un cliente</option>
                {clients.map((client) => (
                  <option key={client.id} value={client.id}>
                    {client.name}
                  </option>
                ))}
              </select>
            </div>
            <div style={FIELD_STYLE}>
              <label style={LABEL_STYLE}>Nombre de la estrategia *</label>
              <input
                value={form.title}
                onChange={(e) => setField('title', e.target.value)}
                placeholder="Ej. Escalamiento abril – conversiones"
                style={INPUT_STYLE}
              />
            </div>
            <div style={FIELD_STYLE}>
              <label style={LABEL_STYLE}>Mes *</label>
              <input
                type="month"
                value={form.month}
                onChange={(e) => setField('month', e.target.value)}
                style={INPUT_STYLE}
              />
            </div>
            <div style={FIELD_STYLE}>
              <label style={LABEL_STYLE}>Estado inicial</label>
              <select
                value={form.status}
                onChange={(e) => setField('status', e.target.value)}
                style={INPUT_STYLE as React.CSSProperties}
              >
                <option value="pending">Pendiente</option>
                <option value="active">Activa</option>
              </select>
            </div>
            <div style={FIELD_STYLE}>
              <label style={LABEL_STYLE}>Presupuesto mensual total</label>
              <input
                type="number"
                min="0"
                value={form.monthly_budget}
                onChange={(e) => setField('monthly_budget', e.target.value)}
                placeholder="25000000"
                style={INPUT_STYLE}
              />
            </div>
          </div>

          {/* ── 2: CAMPAÑAS ── */}
          <SectionHeading label="CAMPAÑAS" />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {campaigns.map((camp, campIdx) => (
              <CampaignBlock
                key={campIdx}
                campaign={camp}
                campIdx={campIdx}
                onChange={(updated) => updateCampaign(campIdx, updated)}
                onRemove={() => removeCampaign(campIdx)}
              />
            ))}
            <button
              type="button"
              onClick={() => setCampaigns((prev) => [...prev, emptyCampaign()])}
              style={{
                alignSelf: 'flex-start',
                background: 'transparent',
                border: '1px solid color-mix(in srgb, var(--cyan) 30%, transparent)',
                borderRadius: 8,
                color: 'var(--cyan)',
                cursor: 'pointer',
                padding: '7px 16px',
                fontSize: '0.76rem',
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <Plus size={13} /> Nueva campaña
            </button>
          </div>

          {/* ── 3: OPTIMIZACIÓN PROGRAMADA ── */}
          <SectionHeading label="OPTIMIZACIÓN PROGRAMADA" />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div style={FIELD_STYLE}>
              <label style={LABEL_STYLE}>Optimizar creativos</label>
              <input
                type="date"
                value={form.optimize_creatives_date}
                onChange={(e) => setField('optimize_creatives_date', e.target.value)}
                style={INPUT_STYLE}
              />
            </div>
            <div style={FIELD_STYLE}>
              <label style={LABEL_STYLE}>Optimizar conjuntos</label>
              <input
                type="date"
                value={form.optimize_adsets_date}
                onChange={(e) => setField('optimize_adsets_date', e.target.value)}
                style={INPUT_STYLE}
              />
            </div>
          </div>

          {/* ── 4: NOTAS ── */}
          <SectionHeading label="NOTAS" />
          <div style={{ display: 'grid', gap: 12 }}>
            <div style={FIELD_STYLE}>
              <label style={LABEL_STYLE}>Resumen ejecutivo</label>
              <textarea
                rows={3}
                value={form.ai_summary}
                onChange={(e) => setField('ai_summary', e.target.value)}
                style={TEXTAREA_STYLE}
              />
            </div>
            <div style={FIELD_STYLE}>
              <label style={LABEL_STYLE}>Notas adicionales</label>
              <textarea
                rows={3}
                value={form.notes}
                onChange={(e) => setField('notes', e.target.value)}
                style={TEXTAREA_STYLE}
              />
            </div>
          </div>

          {/* ── REGISTRO DE CAMBIO (solo edición) ── */}
          {isEditing && (
            <>
              <SectionHeading label="REGISTRO DE CAMBIO" />
              <div style={FIELD_STYLE}>
                <label style={LABEL_STYLE}>Resumen del cambio</label>
                <input
                  value={form.change_summary}
                  onChange={(e) => setField('change_summary', e.target.value)}
                  placeholder="Ej. Ajuste de presupuesto y segmentación"
                  style={INPUT_STYLE}
                />
              </div>
            </>
          )}

          {errorMessage && (
            <p style={{ marginTop: 12, fontSize: '0.8rem', color: 'var(--danger)' }}>
              {errorMessage}
            </p>
          )}
        </div>

        {/* Footer */}
        <div
          className="modal-footer"
          style={{ borderTop: '1px solid color-mix(in srgb, var(--cyan) 10%, transparent)' }}
        >
          <button className="btn-ghost" onClick={handleClose}>
            Cancelar
          </button>
          <button
            onClick={() => void handleSubmit()}
            disabled={!canSave || saving}
            style={{
              padding: '9px 24px',
              borderRadius: 8,
              border: 'none',
              cursor: canSave && !saving ? 'pointer' : 'not-allowed',
              background: 'var(--cyan)',
              color: '#000',
              fontWeight: 700,
              fontSize: '0.8rem',
              letterSpacing: '0.06em',
              opacity: !canSave || saving ? 0.45 : 1,
              fontFamily: 'JetBrains Mono, monospace',
            }}
          >
            {saving ? 'GUARDANDO...' : isEditing ? 'GUARDAR CAMBIOS' : 'CREAR ESTRATEGIA'}
          </button>
        </div>
      </div>
    </div>
  );
}
