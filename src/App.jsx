import React, { useState, useEffect, useMemo } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './components/ui/card';
import { Button } from './components/ui/button';
import { Input } from './components/ui/input';
import { Label } from './components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './components/ui/select';
import { Badge } from './components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './components/ui/tabs';
import { Alert, AlertDescription } from './components/ui/alert';

import { RefreshCw, TrendingUp, Info, CheckCircle, AlertCircle, AlertTriangle, Brain, Globe, MapPin, DollarSign, Copy, Download, BarChart3, Target, Shield, Clock, Zap, Keyboard, ChevronDown, Settings, XCircle, HelpCircle, Search } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';

// Core functionality imports
import ptuModels from './ptu_supported_models.json';
import AzureOpenAIPricingService from "./enhanced_pricing_service.js";
import enhancedModelConfig from "./enhanced_model_config.json";
import correctedPricingData from './corrected_pricing_data.json';
import { calculateOfficialPTUPricing, OFFICIAL_PTU_PRICING, resolveLivePTUPricing } from "./officialPTUPricing.js";
import { getTokenPricing, resolveTokenPricing, hasTokenPricing, getCachedInputRatio } from "./official_token_pricing.js";
import { getPriorityPricing, calculateMixedTokenCost } from './priorityPricing.js';
import { getProcessingRecommendation, getPaygoLabel, PROCESSING_ASSUMPTION, PRIORITY_CAVEAT, SPILLOVER_ASSUMPTION } from './processingRecommendation.js';
import { buildPtuSizingKql } from './ptuSizingKql.js';
import {
  REGION_MODEL_AVAILABILITY, AVAILABILITY_SOURCE, AVAILABILITY_REVIEWED_AT,
  getRegionsByZone, isGovernmentRegion, getProvisionedDeployments, getRegionsForDeployment
} from "./regionModelAvailability.js";
import { getThroughputPerPTU, normalizeTPM, splitWeightedTPM, toDeployablePTU } from './ptuSizing.js';
import ExternalPricingService from './ExternalPricingService.js';
import ExportService from './ExportService.js';

// Enhanced UX Components
import SmartNumberInput from './components/SmartNumberInput';
import EnhancedResults from './components/EnhancedResults';

import AccessibilityEnhancements, { announceToScreenReader } from './components/AccessibilityEnhancements';
import { SkeletonCard, CalculationLoader, SuccessAnimation, AnimatedButton, PulsingIndicator } from './components/EnhancedUI';

// Existing components
import InteractiveCharts from './components/InteractiveCharts';
import WelcomeModal from './components/WelcomeModal';
import GuidedTour from './components/GuidedTour';
import QualificationWizard from './components/QualificationWizard';
import { TooltipIcon, TooltipText } from './components/Tooltip';
import './App.css';
import Modal from './components/ui/Modal';

// Optimization & Throttling Prevention features
import MaxTokensOptimizer from './components/MaxTokensOptimizer';
import LeakyBucketVisualization from './components/LeakyBucketVisualization';
import ThrottlingAdvisor from './components/ThrottlingAdvisor';
import SpilloverComparison from './components/SpilloverComparison';
import RetryCalculator from './components/RetryCalculator';
import RightSizeWizard from './components/RightSizeWizard';

const DEFAULT_MODEL = 'gpt-6-sol';
const DEFAULT_REGION = 'eastus';
const DEPLOYMENT_LABELS = { global: 'Global', dataZone: 'Data Zone', regional: 'Regional' };

function App() {
  // Enhanced features state
  // console.log('🎯 App loading'); // Debug only
  const [showInteractiveCharts, setShowInteractiveCharts] = useState(true);
  const [collapsed, setCollapsed] = useState({
    pricingStatus: true,
    kqlQuery: true,
    noLogAnalytics: true,
  });

  // Optimization tab shared state
  const [optimizationInputs, setOptimizationInputs] = useState({
    maxTokens: 4096,
    actualOutputTokens: 200,
    promptTokens: 500,
    hasRetryLogic: false,
    isStreamingWorkload: false,
    hasAPIM: false,
    isLatencyCritical: false,
  });
  
  // State management
  const [selectedRegion, setSelectedRegion] = useState(DEFAULT_REGION);
  const [selectedModel, setSelectedModel] = useState(DEFAULT_MODEL);
  const [deploymentChoice, setSelectedDeployment] = useState('global');
  // Not every model has every provisioned deployment type
  const offeredDeployments = enhancedModelConfig.models[selectedModel]?.deployments ?? {};
  const selectedDeployment = offeredDeployments[deploymentChoice] ? deploymentChoice : 'global';
  const [useCustomPricing, setUseCustomPricing] = useState(false);
  const [isGovernmentRegionSelected, setIsGovernmentRegionSelected] = useState(false);
  const [processingInputs, setProcessingInputs] = useState({
    priorityShare: 0,
    spilloverPriorityShare: 0
  });
  
  // KQL form data - ALL VALUES SET TO 0 EXCEPT MONTHLY MINUTES
  const [formData, setFormData] = useState({
    avgTPM: 0,
    p99TPM: 0,
    maxTPM: 0,
    avgPTU: 0,
    p99PTU: 0,
    maxPTU: 0,
    recommendedPTU: 0,
    monthlyMinutes: 43800,
    basePTUs: 0,
    // Separate input/output TPM for accurate output-weighted PTU sizing
    avgInputTPM: 0,
    avgOutputTPM: 0,
    // Task 3: Input/Output token fields for PAYG calculation
    inputTokensMonthly: 0,
    outputTokensMonthly: 0,
    inputOutputRatio: 0.5,  // Default 50/50 split (fallback when separate TPM not provided)
    cacheRate: 0  // Prompt cache hit rate (0-1). Reduces effective input tokens in PTU sizing.
  });
  
  // Custom pricing data - aligned with official PTU reservation pricing
  const [customPricing, setCustomPricing] = useState({
    paygo_input: '',
    paygo_output: '',
    ptu_hourly: 1.00,      // Official US$1/PTU-hour base rate (on-demand)
    ptu_monthly: 260,      // Monthly reservation: $260/PTU/month (Global)
    ptu_yearly: 2652       // 1-Year reservation: $2,652/PTU/year (Global)
  });

  // Task 7: Load custom pricing from localStorage on component mount
  useEffect(() => {
    const savedCustomPricing = localStorage.getItem('azurePTUCustomPricing');
    if (savedCustomPricing) {
      try {
        setCustomPricing(JSON.parse(savedCustomPricing));
      } catch (error) {
        // silenced: failed to load custom pricing
      }
    }
    
    const savedUseCustomPricing = localStorage.getItem('azurePTUUseCustomPricing');
    if (savedUseCustomPricing) {
      setUseCustomPricing(savedUseCustomPricing === 'true');
    }
  }, []);

  // Task 7: Save custom pricing to localStorage when it changes
  useEffect(() => {
    localStorage.setItem('azurePTUCustomPricing', JSON.stringify(customPricing));
  }, [customPricing]);

  // Task 7: Save custom pricing toggle to localStorage
  useEffect(() => {
    localStorage.setItem('azurePTUUseCustomPricing', useCustomPricing.toString());
  }, [useCustomPricing]);

  // Government region detection
  useEffect(() => {
    const isGov = isGovernmentRegion(selectedRegion);
    setIsGovernmentRegionSelected(isGov);

    // Auto-adjust deployment type for government regions
    if (isGov) {
      const regionInfo = REGION_MODEL_AVAILABILITY[selectedRegion];
      if (regionInfo && regionInfo.available_deployments.length > 0) {
        const availableDeployments = regionInfo.available_deployments;
        // If current deployment not available in gov region, switch to first available
        if (!availableDeployments.includes(selectedDeployment)) {
          setSelectedDeployment(availableDeployments[0]);
        }
      }
      // If current model is not available in this region, switch to first available
      if (regionInfo && regionInfo.available_models) {
        const availableModels = Object.keys(regionInfo.available_models);
        if (availableModels.length > 0 && !availableModels.includes(selectedModel)) {
          setSelectedModel(availableModels[0]);
        }
      }
    }
  }, [selectedRegion, selectedDeployment, selectedModel]);
  
  // Task 9: External Pricing Service initialization
  const externalPricingService = useMemo(() => new ExternalPricingService(), []);
  const azurePricingService = useMemo(() => new AzureOpenAIPricingService(), []);
  const exportService = useMemo(() => new ExportService(), []);
  
  // Task 9: External pricing data state
  const [externalPricingData, setExternalPricingData] = useState(null);
  const [pricingUpdateInfo, setPricingUpdateInfo] = useState(null);
  const [isLoadingExternalPricing, setIsLoadingExternalPricing] = useState(false);
  const [isLoadingLivePricing, setIsLoadingLivePricing] = useState(false);
  const [livePricingData, setLivePricingData] = useState(null);
  
  // Task 9: Load external pricing data on component mount
  useEffect(() => {
    const loadExternalPricing = async () => {
      setIsLoadingExternalPricing(true);
      try {
        const data = await externalPricingService.loadPricingData();
        setExternalPricingData(data);
        
        // Check for updates
        const updateInfo = await externalPricingService.checkForUpdates();
        setPricingUpdateInfo(updateInfo);
        
      } catch (error) {
        console.error('Failed to load bundled pricing:', error);
      } finally {
        setIsLoadingExternalPricing(false);
      }
    };
    
    loadExternalPricing();
  }, [externalPricingService]);

  // Onboarding state management
  const [showQualificationWizard, setShowQualificationWizard] = useState(false);
  const [qualificationResult, setQualificationResult] = useState(null);
  const [showWelcomeModal, setShowWelcomeModal] = useState(false);
  const [showGuidedTour, setShowGuidedTour] = useState(false);
  const [showReadmeModal, setShowReadmeModal] = useState(false);

  // Check if user is first-time visitor
  useEffect(() => {
    const hasVisited = localStorage.getItem('azurePTUCalculatorVisited');
    const hasCompletedOnboarding = localStorage.getItem('azurePTUOnboardingCompleted');
    const hasCompletedQualification = localStorage.getItem('azurePTUQualificationCompleted');
    
    if (!hasVisited && !hasCompletedOnboarding && !hasCompletedQualification) {
      // First-time visitor - show qualification wizard
      setShowQualificationWizard(true);
      localStorage.setItem('azurePTUCalculatorVisited', 'true');
    }
  }, []);

  // Onboarding handlers
  const handleQualificationComplete = (result) => {
    setShowQualificationWizard(false);
    setQualificationResult(result);
    localStorage.setItem('azurePTUQualificationCompleted', 'true');
    localStorage.setItem('azurePTUOnboardingCompleted', 'true');
  };

  const handleQualificationSkip = () => {
    setShowQualificationWizard(false);
    localStorage.setItem('azurePTUQualificationCompleted', 'true');
    localStorage.setItem('azurePTUOnboardingCompleted', 'true');
  };

  const handleStartTour = () => {
    setShowWelcomeModal(false);
    setShowGuidedTour(true);
  };

  const handleCompleteTour = () => {
    setShowGuidedTour(false);
    localStorage.setItem('azurePTUOnboardingCompleted', 'true');
  };

  const handleSkipTour = () => {
    setShowGuidedTour(false);
    localStorage.setItem('azurePTUOnboardingCompleted', 'true');
  };

  const handleCloseWelcome = () => {
    setShowWelcomeModal(false);
    localStorage.setItem('azurePTUOnboardingCompleted', 'true');
  };

  // Function to populate sample data for the guided tour
  const populateSampleData = () => {
    setFormData(prev => ({
      ...prev,
      avgTPM: 25000,        // Sample: 25K tokens per minute
      p99TPM: 45000,        // Sample: 45K peak tokens per minute
      maxTPM: 60000,        // Sample: 60K max tokens per minute
      recommendedPTU: 0,    // Will be calculated
      monthlyMinutes: 43800 // Keep existing monthly minutes
    }));
  };
  
  // Helper function to get current model throughput
  const getCurrentModelThroughput = () => {
    return getThroughputPerPTU(enhancedModelConfig.models[selectedModel], selectedDeployment);
  };

  // Helper: get output token weight for selected model
  const getModelOutputWeight = () => {
    const modelConfig = enhancedModelConfig.models[selectedModel];
    return modelConfig?.output_weight || 1;
  };

  // Input-token equivalents, with the model's output weight and cached-token weight
  const toNormalizedTPM = (inputTPM, outputTPM) => normalizeTPM({
    inputTPM, outputTPM,
    outputWeight: getModelOutputWeight(),
    cacheRate: formData.cacheRate || 0,
    cachedInputWeight: enhancedModelConfig.models[selectedModel]?.cached_input_weight ?? 0
  });

  // Helper: resolve effective input/output TPM from available data sources
  const resolveInputOutputTPM = () => {
    if (formData.avgInputTPM > 0 || formData.avgOutputTPM > 0) {
      // Separate input/output TPM provided (preferred — most accurate)
      return { inputTPM: formData.avgInputTPM, outputTPM: formData.avgOutputTPM, source: 'separate_tpm' };
    }
    if (formData.avgTPM > 0) {
      // Combined AvgTPM from KQL already carries the output weight: undo it, then split by ratio
      return {
        ...splitWeightedTPM(formData.avgTPM, formData.inputOutputRatio, getModelOutputWeight()),
        source: 'combined_tpm_ratio'
      };
    }
    if (formData.inputTokensMonthly > 0 || formData.outputTokensMonthly > 0) {
      // Derive TPM from Method B monthly token counts
      return {
        inputTPM: formData.monthlyMinutes > 0 ? formData.inputTokensMonthly / formData.monthlyMinutes : 0,
        outputTPM: formData.monthlyMinutes > 0 ? formData.outputTokensMonthly / formData.monthlyMinutes : 0,
        source: 'monthly_tokens'
      };
    }
    return { inputTPM: 0, outputTPM: 0, source: 'none' };
  };

  // Helper: label for how TPM source was determined (for UI display)
  const tpmSourceLabel = () => {
    const { source } = resolveInputOutputTPM();
    if (source === 'separate_tpm') return ' Using separate input/output TPM (most accurate).';
    if (source === 'combined_tpm_ratio') return ' Combined TPM split by I/O ratio (estimated).';
    if (source === 'monthly_tokens') return ' Derived from monthly token counts.';
    return '';
  };

  // Task 4: PTU validation function
  const validatePTUInput = (ptuValue, fieldName) => {
    if (!ptuValue || ptuValue <= 0) return null;
    
    const modelConfig = enhancedModelConfig.models[selectedModel];
    if (!modelConfig) return null;
    
    const deployment = modelConfig.deployments[selectedDeployment];
    if (!deployment) return null;
    
    const minPTU = deployment.min_ptu;
    const increment = deployment.increment;
    const warnings = [];
    
    // Check minimum requirement
    if (ptuValue < minPTU) {
      warnings.push(`Below minimum of ${minPTU} PTUs for ${selectedModel} (${selectedDeployment} deployment)`);
    }
    
    // Check increment alignment
    const rounded = toDeployablePTU(ptuValue, deployment);
    if (ptuValue > minPTU && ptuValue !== rounded) {
      warnings.push(`Must be in increments of ${increment}. Suggested: ${rounded} PTUs`);
    }
    
    // Check realistic maximum (warning at 1000+ PTUs)
    if (ptuValue > 1000) {
      warnings.push(`Very high PTU count (${ptuValue}). Please verify this is correct.`);
    }
    
    return warnings.length > 0 ? warnings : null;
  };

  // Get PTU validation warnings for display
  const getPTUValidationWarnings = () => {
    const warnings = [];
    
    if (formData.avgPTU > 0) {
      const avgWarnings = validatePTUInput(formData.avgPTU, 'Average PTU');
      if (avgWarnings) warnings.push({ field: 'Average PTU', warnings: avgWarnings });
    }
    
    if (formData.p99PTU > 0) {
      const p99Warnings = validatePTUInput(formData.p99PTU, 'P99 PTU');
      if (p99Warnings) warnings.push({ field: 'P99 PTU', warnings: p99Warnings });
    }
    
    if (formData.maxPTU > 0) {
      const maxWarnings = validatePTUInput(formData.maxPTU, 'Max PTU');
      if (maxWarnings) warnings.push({ field: 'Max PTU', warnings: maxWarnings });
    }
    
    if (formData.recommendedPTU > 0) {
      const recWarnings = validatePTUInput(formData.recommendedPTU, 'Recommended PTU');
      if (recWarnings) warnings.push({ field: 'Recommended PTU', warnings: recWarnings });
    }
    
    return warnings;
  };

  const currentPricing = useMemo(() => getCurrentPricing(), [
    selectedModel, selectedDeployment, selectedRegion, useCustomPricing,
    customPricing, livePricingData, isLoadingLivePricing
  ]);
  const paygoAvailable = hasTokenPricing(currentPricing.tokenPricing);
  const priorityPricing = useMemo(
    () => getPriorityPricing(selectedModel, selectedDeployment, selectedRegion),
    [selectedModel, selectedDeployment, selectedRegion]
  );
  const scenarioPricing = useMemo(() => calculateMixedTokenCost({
    inputMillions: 0,
    outputMillions: 0,
    priorityShare: processingInputs.priorityShare,
    standardPricing: currentPricing.tokenPricing,
    priorityPricing
  }), [processingInputs.priorityShare, currentPricing, priorityPricing]);
  const calculationKey = useMemo(() => ({
    formData, currentPricing, priorityPricing, processingInputs,
    isLatencyCritical: optimizationInputs.isLatencyCritical
  }), [formData, currentPricing, priorityPricing, processingInputs, optimizationInputs.isLatencyCritical]);
  
  const [calculations, setCalculations] = useState({});
  const [pricingStatus, setPricingStatus] = useState({
    lastRefreshed: new Date().toLocaleString(),
    isLoading: false,
    usingLiveData: false,
    dataExpiry: new Date(Date.now() + 3 * 60 * 60 * 1000).toLocaleString() // 3 hours from now
  });
  
  // Loading states
  const [isCalculating, setIsCalculating] = useState(false);
  const [isLoadingPricingData, setIsLoadingPricingData] = useState(false);
  
  // Enhanced UX state variables for 10 improvements
  const [calculatorMode, setCalculatorMode] = useState('quick'); // 'quick' | 'advanced' | 'expert'
  const [inputValidation, setInputValidation] = useState({});
  const [smartSuggestions, setSmartSuggestions] = useState([]);
  const [showSuccessAnimation, setShowSuccessAnimation] = useState(false);
  // inputHistory removed — localStorage is used directly in addToInputHistory
  const [keyboardShortcuts, setKeyboardShortcuts] = useState(true);
  const [autoSave, setAutoSave] = useState(true);
  const [enhancedResults, setEnhancedResults] = useState(null);
  const [showSkeletonLoading, setShowSkeletonLoading] = useState(false);
  const [accessibilityMode, setAccessibilityMode] = useState(false);

  // Feature toggle booleans for Enhancement Features panel
  const enableSmartInputs = true;
  const enableEnhancedResults = true;
  
  // Pricing validation state - temporarily disabled
  // const [pricingValidation, setPricingValidation] = useState(null);
  // const [showPricingValidation, setShowPricingValidation] = useState(false);
  // const [isValidatingPricing, setIsValidatingPricing] = useState(false);

  // Check if user has entered valid data

  // Keyboard shortcuts (Enhancement #2)
  // Use refs to avoid stale closures without re-registering on every render
  const handleExportCSVRef = React.useRef(null);

  useEffect(() => {
    if (!keyboardShortcuts) return;

    const handleKeyDown = (e) => {
      // Ctrl/Cmd + Enter: Run calculation (triggers reactively via useEffect)
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        // Calculation runs automatically via useEffect
      }
      // Ctrl/Cmd + E: Export results
      if ((e.ctrlKey || e.metaKey) && e.key === 'e') {
        e.preventDefault();
        if (calculations.monthlyPtuCost || calculations.monthlyPaygoCost) {
          handleExportCSVRef.current?.();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [keyboardShortcuts, calculations]);

  // Auto-save functionality (Enhancement #6)
  useEffect(() => {
    if (!autoSave) return;
    
    const saveData = {
      formData,
      selectedModel,
      selectedRegion,
      selectedDeployment,
      calculatorMode,
      timestamp: Date.now()
    };
    
    localStorage.setItem('azurePTUAutoSave', JSON.stringify(saveData));
  }, [formData, selectedModel, selectedRegion, selectedDeployment, calculatorMode, autoSave]);

  // Load auto-saved data
  useEffect(() => {
    const saved = localStorage.getItem('azurePTUAutoSave');
    if (saved) {
      try {
        const data = JSON.parse(saved);
        // Only load if data is less than 24 hours old
        if (Date.now() - data.timestamp < 24 * 60 * 60 * 1000) {
          setFormData(data.formData || formData);
          // A saved model or region may have been retired from the catalog since
          if (ptuModels.ptu_supported_models[data.selectedModel]) setSelectedModel(data.selectedModel);
          if (REGION_MODEL_AVAILABILITY[data.selectedRegion]) setSelectedRegion(data.selectedRegion);
          setSelectedDeployment(data.selectedDeployment || selectedDeployment);
          setCalculatorMode(data.calculatorMode || calculatorMode);
        }
      } catch (error) {
        
      }
    }
  }, []); // Only run once on mount

  // Function to load from input history (Enhancement #3)
  const loadFromHistory = (historyEntry) => {
    setFormData(historyEntry.formData);
    setSelectedModel(historyEntry.selectedModel);
    setSelectedRegion(historyEntry.selectedRegion);
    setSelectedDeployment(historyEntry.selectedDeployment);
    
    // Announce to screen reader if accessibility is enabled
    if (accessibilityMode) {
      announceToScreenReader(`Loaded calculation from ${new Date(historyEntry.timestamp).toLocaleDateString()}`);
    }
  };

  // Function to add calculation to history
  const addToInputHistory = () => {

    const historyEntry = {
      formData,
      selectedModel,
      selectedRegion,
      selectedDeployment,
      timestamp: Date.now(),
      id: Date.now().toString()
    };
    
    try {
      const history = JSON.parse(localStorage.getItem('azurePTUInputHistory') || '[]');
      const updatedHistory = [historyEntry, ...history.slice(0, 9)]; // Keep last 10 entries
      localStorage.setItem('azurePTUInputHistory', JSON.stringify(updatedHistory));
    } catch (error) {
      
    }
  };

  // Check if user has entered valid data

  // Test Azure API connection
  const testAzureAPI = async () => {
    try {
      const testResult = await azurePricingService.getPricing(DEFAULT_MODEL, 'eastus2', 'global');
      
      const isDevelopment = testResult?.source === 'live-simulated';
      const isLive = testResult?.source === 'live';
      const isFallback = testResult?.source === 'fallback';
      
      const resultMsg = `Azure API Test Result:

${isDevelopment ? '🚧 DEVELOPMENT MODE' : isLive ? '🌐 PRODUCTION MODE' : '⚠️ FALLBACK MODE'}

Status: ${testResult?.source || 'unknown'}
Source: ${
  isDevelopment ? 'Simulated live data (local development)' :
  isLive ? 'Live Azure API via Vercel' : 
  'Static fallback data'
}

PAYG Pricing:
• Input: $${testResult?.paygo?.input || 'N/A'}/1M tokens
• Output: $${testResult?.paygo?.output || 'N/A'}/1M tokens

PTU Pricing:
• Global: $${testResult?.ptu?.global || 'N/A'}/hour
• Data Zone: $${testResult?.ptu?.dataZone || 'N/A'}/hour
• Regional: $${testResult?.ptu?.regional || 'N/A'}/hour

${testResult?.strategy_used ? `Strategy: ${testResult.strategy_used}` : ''}
${testResult?.total_items ? `Items Found: ${testResult.total_items}` : ''}
${testResult?.timestamp ? `Timestamp: ${new Date(testResult.timestamp).toLocaleString()}` : ''}

${isDevelopment ? '\n💡 Deploy to Vercel to test real Azure API integration!' : ''}`;

      alert(resultMsg);
    } catch (error) {
      console.error('❌ Azure API test failed:', error);
      alert(`Azure API Test Failed:

${error.message}

Check browser console for detailed error information.`);
    }
  };

  // Function to refresh pricing data
  const refreshPricingData = async () => {
    if (!selectedModel) return;
    
    setPricingStatus(prev => ({ ...prev, isLoading: true }));
    
    try {
      // Clear Azure pricing service cache and fetch fresh data
      azurePricingService.cache.clear();
      
      // Fetch fresh live pricing data
      const livePricing = await azurePricingService.getPricing(selectedModel, selectedRegion, selectedDeployment);
      setLivePricingData(livePricing);
      
      setPricingStatus(prev => ({
        ...prev,
        isLoading: false,
        usingLiveData: livePricing?.source === 'live',
        pricingSource: livePricing?.source || 'unknown',
        lastRefreshed: new Date().toLocaleString(),
        dataExpiry: livePricing && livePricing.timestamp 
          ? new Date(new Date(livePricing.timestamp).getTime() + 3 * 60 * 60 * 1000).toLocaleString()
          : new Date(Date.now() + 3 * 60 * 60 * 1000).toLocaleString()
      }));
    } catch (error) {
      
      setPricingStatus(prev => ({
        ...prev,
        isLoading: false,
        usingLiveData: false,
        pricingSource: 'error'
      }));
    }
  };
  // Enhanced PTU calculation with model-specific minimums and increments
  const calculateEnhancedPTU = (avgTPM, model, deploymentType) => {
    const modelConfig = enhancedModelConfig.models[model];
    if (!modelConfig) {
      
      return { calculatedPTU: 0, ptuNeeded: 0, isUsingMinimum: false, increment: 1, throughput: 50000 };
    }

    const deployment = modelConfig.deployments[deploymentType];
    if (!deployment) {
      
      return { calculatedPTU: 0, ptuNeeded: 0, isUsingMinimum: false, increment: 1, throughput: 50000 };
    }

    const throughput = getThroughputPerPTU(modelConfig, deploymentType);
    const minPTU = deployment.min_ptu;
    const increment = deployment.increment;

    // Calculate raw PTU requirement based on throughput
    const rawPTU = avgTPM > 0 ? Math.ceil(avgTPM / throughput) : 0;
    
    const finalPTU = toDeployablePTU(rawPTU, deployment);
    
    return {
      calculatedPTU: rawPTU,
      ptuNeeded: finalPTU,
      isUsingMinimum: rawPTU < minPTU,
      increment: increment,
      throughput: throughput,
      minPTU: minPTU
    };
  };


  const hasValidData = formData.avgTPM > 0 || formData.avgInputTPM > 0 || formData.avgOutputTPM > 0 || formData.recommendedPTU > 0 || formData.p99TPM > 0 || formData.inputTokensMonthly > 0 || formData.outputTokensMonthly > 0 || formData.avgPTU > 0 || formData.p99PTU > 0 || formData.maxPTU > 0 || formData.maxTPM > 0;

  // Load live pricing data when model or deployment changes
  useEffect(() => {
    let cancelled = false;
    const loadPricingData = async () => {
      if (!selectedModel) return;
      
      setPricingStatus(prev => ({ ...prev, isLoading: true }));
      setIsLoadingLivePricing(true);
      
      try {
        // Map deployment types to enhanced service format
        const deploymentTypeMap = {
          global: "global",
          dataZone: "dataZone", 
          regional: "regional"
        };
        
        const enhancedDeploymentType = deploymentTypeMap[selectedDeployment] || "data-zone";
        const pricing = await azurePricingService.getPricing(selectedModel, selectedRegion, enhancedDeploymentType);
        if (cancelled) return;
        
        setLivePricingData(pricing);
        setPricingStatus(prev => ({
          ...prev,
          isLoading: false,
          usingLiveData: pricing.source === 'live',
          pricingSource: pricing.source,
          lastRefreshed: new Date().toLocaleString()
        }));
      } catch (error) {
        if (cancelled) return;
        console.error('Failed to load live pricing:', error);
        setLivePricingData(null);
        setPricingStatus(prev => ({
          ...prev,
          isLoading: false,
          usingLiveData: false
        }));
      } finally {
        if (!cancelled) setIsLoadingLivePricing(false);
      }
    };
    
    loadPricingData();
    return () => { cancelled = true; };
  }, [azurePricingService, selectedModel, selectedDeployment, selectedRegion]);

  // Get current pricing from service
  function getCurrentPricing(ignoreCustom = false) {
    if (useCustomPricing && !ignoreCustom) {
      return {
        tokenPricing: {
          input: customPricing.paygo_input,
          output: customPricing.paygo_output,
          source: 'custom'
        },
        paygo_input: customPricing.paygo_input,
        paygo_output: customPricing.paygo_output,
        ptu_hourly: customPricing.ptu_hourly,
        ptu_monthly: customPricing.ptu_monthly,
        ptu_yearly: customPricing.ptu_yearly,
        minPTU: 15,
        tokensPerPTUPerMinute: getCurrentModelThroughput()
      };
    }
    
    try {
      // PRIORITY 1: Use live Azure API pricing data when available
      let livePAYGO = null;
      let livePTU = null;
      let pricingSource = 'static';
      
      if (livePricingData?.model === selectedModel && livePricingData?.region === selectedRegion
          && livePricingData?.deployment === selectedDeployment
          && (livePricingData.source === 'live' || livePricingData.source === 'fallback')) {
        const hasPtu = (livePricingData.ptu?.global > 0 || livePricingData.ptu?.dataZone > 0 || livePricingData.ptu?.regional > 0);
        const resolved = resolveTokenPricing(selectedModel, selectedDeployment, livePricingData);
        if (resolved.source === 'live') livePAYGO = resolved;
        if (hasPtu) {
          livePTU = resolveLivePTUPricing(livePricingData.ptu, selectedRegion, selectedDeployment);
        }
        pricingSource = livePricingData.source === 'live' ? 'azure-api-live' : 'service-fallback';
        
      }
      
      // TASK 2: Use official PTU pricing alignment (prefer authoritative corrected_pricing_data.json)
      let officialPTUPricing = calculateOfficialPTUPricing
        ? calculateOfficialPTUPricing(selectedRegion, selectedDeployment)
        : null;

      // If calculateOfficialPTUPricing is unavailable or missing reservation values,
      // fall back to corrected_pricing_data.json which contains authoritative reservation rates.
      const correctedModel = correctedPricingData.models?.[selectedModel];
      const correctedReservations = correctedModel?.reservations?.[selectedDeployment] || correctedModel?.reservations?.global || null;

      // Ensure officialPTUPricing is a valid object before accessing properties
      if (!officialPTUPricing) {
        officialPTUPricing = { hourly: 1.00, multipliers: {} };
      }

      // Safety guard: Global deployments should not receive a regional premium.
      if (selectedDeployment === 'global') {
        officialPTUPricing.multipliers = officialPTUPricing.multipliers || {};
        officialPTUPricing.multipliers.deployment = 1;
      }

      // Ensure PTU hourly/monthly/yearly align with the official base rate when available
      officialPTUPricing.hourly = officialPTUPricing.hourly || 1.00;
      officialPTUPricing.monthly = officialPTUPricing.monthly || Math.round(officialPTUPricing.hourly * 24 * 30.4167);
      officialPTUPricing.yearly = officialPTUPricing.yearly || Math.round(officialPTUPricing.hourly * 730 * 12 * 0.3027);
      
      // PRIORITY 2: Use official token pricing for PAYG (fallback from live API)
      const tokenPricing = getTokenPricing(selectedModel, selectedDeployment);
      const tokenPricingIsFallback = !tokenPricing.available;
      const resolvedTokenPricing = livePAYGO || tokenPricing;
      
      // PRIORITY 3: Use per-deployment reservation rates from officialPTUPricing (which has correct rates per deployment type)
      const ptuMonthly = livePTU?.monthly || officialPTUPricing?.reservationMonthly || correctedReservations?.monthly || (officialPTUPricing?.hourly ? Math.round(officialPTUPricing.hourly * 24 * 30.4167) : 730);
      const ptuYearly = livePTU?.yearly || officialPTUPricing?.yearly || correctedReservations?.yearly || 2652;

      return {
        tokenPricing: resolvedTokenPricing,
        paygo_input: resolvedTokenPricing.input,
        paygo_output: resolvedTokenPricing.output,
        ptu_hourly: livePTU?.hourly || officialPTUPricing?.hourly || correctedModel?.ptu?.[selectedDeployment] || 1.00,
        ptu_monthly: ptuMonthly,
        ptu_yearly: ptuYearly,
        minPTU: correctedModel?.minPTU?.[selectedDeployment] || 15,
        tokensPerPTUPerMinute: getCurrentModelThroughput(),
        // Additional metadata for transparency
        officialPricing: officialPTUPricing || { source: 'corrected_pricing_data.json', model: correctedModel },
        pricingSource: pricingSource,
        livePricingTimestamp: livePricingData?.timestamp,
        isLoadingLivePricing: isLoadingLivePricing,
        // Pricing discrepancy detection: compare live API vs hardcoded values
        // Only flag real discrepancies — ignore $0 from API (parsing failure, not real price)
        pricingDiscrepancy: (() => {
          if (!livePAYGO || tokenPricingIsFallback) return null;
          // Skip discrepancy check if live API returned $0 (parsing failure)
          if (livePAYGO.input <= 0 && livePAYGO.output <= 0) return { hasDiscrepancy: false };
          const liveInput = livePAYGO.input > 0 ? livePAYGO.input : tokenPricing.input;
          const liveOutput = livePAYGO.output > 0 ? livePAYGO.output : tokenPricing.output;
          const inputDiff = Math.abs(liveInput - tokenPricing.input) / Math.max(tokenPricing.input, 0.01);
          const outputDiff = Math.abs(liveOutput - tokenPricing.output) / Math.max(tokenPricing.output, 0.01);
          if (inputDiff > 0.1 || outputDiff > 0.1) {
            return {
              hasDiscrepancy: true,
              live: { input: liveInput, output: liveOutput },
              hardcoded: { input: tokenPricing.input, output: tokenPricing.output },
              inputDiffPercent: Math.round(inputDiff * 100),
              outputDiffPercent: Math.round(outputDiff * 100)
            };
          }
          return { hasDiscrepancy: false };
        })()
      };
    } catch (error) {
      console.error('Error getting pricing:', error);
      // Fallback to official base pricing structure
      // Final fallback: use corrected_pricing_data.json entries or safe defaults
      const correctedModel = correctedPricingData.models?.[selectedModel];
      const fallbackTokenPricing = getTokenPricing(selectedModel, selectedDeployment);
      const ptuMonthly = correctedModel?.reservations?.[selectedDeployment]?.monthly || correctedModel?.reservations?.global?.monthly || 260;
      const ptuYearly = correctedModel?.reservations?.[selectedDeployment]?.yearly || correctedModel?.reservations?.global?.yearly || 2652;
      return {
        tokenPricing: fallbackTokenPricing,
        paygo_input: fallbackTokenPricing.input,
        paygo_output: fallbackTokenPricing.output,
        ptu_hourly: correctedModel?.ptu?.[selectedDeployment] || 1.00,
        ptu_monthly: ptuMonthly,
        ptu_yearly: ptuYearly,
        minPTU: correctedModel?.minPTU?.[selectedDeployment] || 15,
        tokensPerPTUPerMinute: getCurrentModelThroughput(),
        officialPricing: { source: 'fallback-corrected_pricing_data.json', model: correctedModel }
      };
    }
  }

  // Calculate costs and recommendations
  useEffect(() => {
    // Only calculate if user has entered valid data
    if (!hasValidData) {
      setCalculations({});
      setIsCalculating(false);
      return;
    }

    // Set loading state
    setIsCalculating(true);

    // Use setTimeout to allow UI to update with loading state
    const calculateAsync = setTimeout(() => {
      try {
                const ptuVariance = formData.p99PTU && formData.avgPTU ? Math.abs(formData.p99PTU - formData.avgPTU) : 0;
    
    // FIXED: PTU calculation logic with output token weighting
    // Resolve input/output TPM and apply model-specific output weight
    const outputWeight = getModelOutputWeight();
    const { inputTPM: effectiveInputTPM, outputTPM: effectiveOutputTPM, source: tpmSource } = resolveInputOutputTPM();
    const rawAvgTPM = effectiveInputTPM + effectiveOutputTPM;
    const normalizedAvgTPM = toNormalizedTPM(effectiveInputTPM, effectiveOutputTPM);
    const weightedAvgTPM = effectiveInputTPM + outputWeight * effectiveOutputTPM;

    // P99 TPM from KQL is output-weighted: recover raw tokens with the same input/output mix
    const sizingInputFraction = rawAvgTPM > 0 ? effectiveInputTPM / rawAvgTPM : formData.inputOutputRatio;
    const p99Raw = splitWeightedTPM(formData.p99TPM || 0, sizingInputFraction, outputWeight);
    const normalizedP99TPM = Math.max(normalizedAvgTPM, toNormalizedTPM(p99Raw.inputTPM, p99Raw.outputTPM));

    // Same rule as RecommendedPTU in the KQL query: size for the higher of average and P99
    const averagePTUData = calculateEnhancedPTU(normalizedAvgTPM, selectedModel, selectedDeployment);
    const enhancedPTUData = calculateEnhancedPTU(normalizedP99TPM, selectedModel, selectedDeployment);
    
    const burstRatio = formData.p99TPM && weightedAvgTPM > 0 ? formData.p99TPM / weightedAvgTPM : 1;
    const peakRatio = formData.maxTPM && weightedAvgTPM > 0 ? formData.maxTPM / weightedAvgTPM : 1;

    // Task 4: Determine which PTU value to use (priority order)
    let manualPTU = 0;
    let manualPTUSource = '';
    
    if (formData.recommendedPTU > 0) {
      manualPTU = formData.recommendedPTU;
      manualPTUSource = 'Recommended PTU';
    } else if (formData.maxPTU > 0) {
      manualPTU = formData.maxPTU;
      manualPTUSource = 'Max PTU';
    } else if (formData.p99PTU > 0) {
      manualPTU = formData.p99PTU;
      manualPTUSource = 'P99 PTU';
    } else if (formData.avgPTU > 0) {
      manualPTU = formData.avgPTU;
      manualPTUSource = 'Average PTU';
    }
    
    // Apply minimum and increment validation to manual PTU if provided
    const deploymentLimits = { min_ptu: enhancedPTUData.minPTU, increment: enhancedPTUData.increment };
    let finalPTU, finalCalculatedPTU;
    if (manualPTU > 0) {
      finalCalculatedPTU = manualPTU;
      finalPTU = toDeployablePTU(manualPTU, deploymentLimits);
    } else {
      finalCalculatedPTU = enhancedPTUData.calculatedPTU;
      finalPTU = enhancedPTUData.ptuNeeded;
    }
    
    const calculatedPTU = finalCalculatedPTU;
    const ptuNeeded = finalPTU;
    
    // FIXED: Check if manual PTU is below minimum (not automatic calculation)
    const isUsingMinimum = manualPTU > 0 
      ? manualPTU < enhancedPTUData.minPTU 
      : enhancedPTUData.isUsingMinimum;

    if (!scenarioPricing.available) {
      setCalculations({ ptuNeeded, enhancedPTUData, isUsingMinimum, pricing: currentPricing, calculationKey });
      setIsCalculating(false);
      return;
    }
    
    const hasMonthlyTokens = formData.inputTokensMonthly > 0 || formData.outputTokensMonthly > 0;
    const inputMillions = (hasMonthlyTokens ? formData.inputTokensMonthly : effectiveInputTPM * formData.monthlyMinutes) / 1000000;
    const outputMillions = (hasMonthlyTokens ? formData.outputTokensMonthly : effectiveOutputTPM * formData.monthlyMinutes) / 1000000;
    const cachedInputRatio = getCachedInputRatio(selectedModel, selectedDeployment) ?? getCachedInputRatio(selectedModel) ?? 1;
    const tokenCostInputs = {
      inputMillions, outputMillions, standardPricing: currentPricing.tokenPricing, priorityPricing,
      cacheRate: formData.cacheRate || 0, cachedInputRatio
    };
    const paygoBreakdown = calculateMixedTokenCost({ ...tokenCostInputs, priorityShare: processingInputs.priorityShare });
    const standardBreakdown = calculateMixedTokenCost({ ...tokenCostInputs, priorityShare: 0 });
    const priorityBreakdown = calculateMixedTokenCost({ ...tokenCostInputs, priorityShare: 100 });
    const monthlyTokens = inputMillions + outputMillions;
    const monthlyPaygoCost = paygoBreakdown.totalCost;
    const monthlyStandardCost = standardBreakdown.totalCost;
    const monthlyPriorityCost = priorityBreakdown.totalCost;
    const isPrioritySupported = priorityPricing.available;
    const inputFraction = monthlyTokens > 0 ? inputMillions / monthlyTokens : formData.inputOutputRatio;
    const processingScenario = {
      ...processingInputs,
      isLatencyCritical: optimizationInputs.isLatencyCritical,
      standardPricing: currentPricing.tokenPricing,
      priorityPricing,
      assumption: PROCESSING_ASSUMPTION
    };
  // Use official Azure convention: 730 hours/month
  const monthlyPtuCost = ptuNeeded * currentPricing.ptu_hourly * 730;
    const monthlyPtuHourlyCost = monthlyPtuCost;
    const monthlyPtuReservationCost = ptuNeeded * currentPricing.ptu_monthly;
  // Yearly reservation cost: monthly equivalent of 1-year reservation
  const yearlyReservationMonthly = (currentPricing.ptu_yearly * ptuNeeded) / 12;
    
    // FIXED: Dynamic utilization calculation
    // Utilization: normalized TPM vs provisioned capacity (in input-token-equivalent units)
    const averageLoad = normalizedAvgTPM > 0 && ptuNeeded > 0 ? normalizedAvgTPM / (ptuNeeded * enhancedPTUData.throughput) : 0;
    const utilizationRate = Math.min(1.0, averageLoad);
    
    // Task 6: Break-even analysis calculations
    const breakEvenAnalysis = (() => {
      if (monthlyPaygoCost === 0 || currentPricing.ptu_monthly === 0 || ptuNeeded === 0) {
        return { breakEvenPTUs: 0, breakEvenUtilization: 0, isPTUCheaper: false };
      }
      
      // True break-even: at what utilization does PTU monthly cost = PAYGO cost?
      // PTU cost is fixed (ptuNeeded × reservation rate), PAYGO scales linearly with usage.
      // Current PAYGO cost corresponds to current utilization rate.
      // Break-even utilization = (PTU cost / PAYGO cost) × current utilization
      const ptuFixedCost = monthlyPtuReservationCost;
      // Uses the unclamped load: PTUs entered by hand can be smaller than the workload.
      const breakEvenUtilization = averageLoad > 0
        ? (ptuFixedCost / monthlyPaygoCost) * averageLoad
        : 0;
      
      // PTU is cheaper when break-even utilization < current utilization
      const isPTUCheaper = monthlyPtuReservationCost < monthlyPaygoCost;
      
      // Break-even PTUs: minimum PTUs where reservation equals current PAYGO spend
      const breakEvenPTUs = currentPricing.ptu_monthly > 0
        ? Math.ceil(monthlyPaygoCost / currentPricing.ptu_monthly)
        : 0;
      
      return { breakEvenPTUs, breakEvenUtilization, isPTUCheaper };
    })();
    
    // Cost per 1M tokens
    const costPer1MTokens = monthlyTokens > 0 ? monthlyPaygoCost / monthlyTokens : 0;
    
    // PTU cost effectiveness
    const ptuCostEffectiveness = monthlyPaygoCost > 0 ? monthlyPtuCost / monthlyPaygoCost : 0;
    
  // Reservation savings vs on-demand hourly
  const monthlySavingsVsOnDemand = Math.max(0, monthlyPtuCost - monthlyPtuReservationCost);
  const monthlyReservationDiscount = monthlyPtuCost > 0 ? Math.round(((monthlyPtuCost - monthlyPtuReservationCost) / monthlyPtuCost) * 100) : 0;
  const oneYearSavings = Math.max(0, monthlyPtuCost - yearlyReservationMonthly);
  const yearlyReservationDiscount = monthlyPtuCost > 0 ? Math.round(((monthlyPtuCost - yearlyReservationMonthly) / monthlyPtuCost) * 100) : 0;
  const oneYearSavingsPercent = yearlyReservationDiscount;
    
    // Monthly savings vs yearly reservation: positive = PTU saves money, negative = PAYGO is cheaper
    const monthlySavings = monthlyPaygoCost - yearlyReservationMonthly;
    
    // Spillover model calculations — use normalized TPM for overflow comparison
    // Without an explicit base, reserve for the average and let the P99 excess spill over
    const hybridBasePTU = toDeployablePTU(
      formData.basePTUs || formData.avgPTU || (manualPTU > 0 && normalizedAvgTPM === 0 ? ptuNeeded : averagePTUData.ptuNeeded),
      deploymentLimits
    );
    const hybridOverflowTPM = Math.max(0, normalizedP99TPM - (hybridBasePTU * currentPricing.tokensPerPTUPerMinute));
    // Back to raw tokens for PAYGO pricing, never more than the traffic that exists
    const normalizedPerRawToken = toNormalizedTPM(inputFraction, 1 - inputFraction);
    const overflowRawTPM = normalizedPerRawToken > 0 ? hybridOverflowTPM / normalizedPerRawToken : 0;
    const estimatedOverflowTokens = (overflowRawTPM * formData.monthlyMinutes) / 1000000;
    const hybridOverflowTokensMonthly = monthlyTokens > 0 ? Math.min(estimatedOverflowTokens, monthlyTokens) : estimatedOverflowTokens;
    const spilloverBreakdown = calculateMixedTokenCost({
      ...tokenCostInputs,
      inputMillions: hybridOverflowTokensMonthly * inputFraction,
      outputMillions: hybridOverflowTokensMonthly * (1 - inputFraction),
      priorityShare: processingInputs.spilloverPriorityShare
    });
    const hybridOverflowCost = spilloverBreakdown.totalCost;
    const hybridBaseCost = hybridBasePTU * currentPricing.ptu_monthly;
    const hybridTotalCost = spilloverBreakdown.available ? hybridBaseCost + hybridOverflowCost : null;
    const hybridYearlyBaseCost = hybridBasePTU * currentPricing.ptu_yearly / 12;
    const hybridYearlyTotalCost = spilloverBreakdown.available ? hybridYearlyBaseCost + hybridOverflowCost : null;
    const recommendationDetails = getProcessingRecommendation({
      monthlyPaygoCost, monthlyPtuReservationCost, yearlyReservationMonthly, hybridTotalCost, hybridYearlyTotalCost,
      ...processingInputs, isLatencyCritical: optimizationInputs.isLatencyCritical,
      priorityAvailable: isPrioritySupported
    });
    const recommendation = recommendationDetails.label;
    const recommendationReason = recommendationDetails.reason;
    const recommendationIcon = recommendationDetails.requiresReview ? '⚠️' : '✅';
    const validationWarnings = [
      PROCESSING_ASSUMPTION, SPILLOVER_ASSUMPTION,
      ...(processingInputs.priorityShare > 0 || processingInputs.spilloverPriorityShare > 0 || optimizationInputs.isLatencyCritical ? [PRIORITY_CAVEAT] : []),
      ...(!spilloverBreakdown.available ? [spilloverBreakdown.reason] : [])
    ];
    
    // FIXED: Dynamic pattern classification
    let usagePattern = 'Steady';
    if (burstRatio > 3.0) {
      usagePattern = 'Spiky';
    } else if (burstRatio > 2.0) {
      usagePattern = 'Bursty';
    }
    
    // FIXED: Dynamic burst frequency calculation (bursts per day)
    const burstFrequency = burstRatio > 2.0 ? Math.min(burstRatio * 1.5, 10) : burstRatio;
    
    // FIXED: Dynamic peak efficiency calculation
    const peakEfficiency = Math.min(utilizationRate * 100, 100);

    // Chart data
    const chartData = [
      { name: getPaygoLabel(processingInputs.priorityShare), cost: monthlyPaygoCost },
      ...(processingInputs.priorityShare > 0 && standardBreakdown.available ? [{ name: 'Standard (0% Priority)', cost: monthlyStandardCost }] : []),
      ...(isPrioritySupported && processingInputs.priorityShare < 100 ? [{ name: 'Priority (100%)', cost: monthlyPriorityCost }] : []),
      { name: 'PTU (On-Demand)', cost: monthlyPtuCost },
      { name: 'PTU (Monthly)', cost: monthlyPtuReservationCost },
      { name: 'PTU (1-Year)', cost: yearlyReservationMonthly },
      ...(spilloverBreakdown.available ? [
        { name: `Spillover monthly (${processingInputs.spilloverPriorityShare}% Priority)`, cost: hybridTotalCost },
        { name: `Spillover 1-year (${processingInputs.spilloverPriorityShare}% Priority)`, cost: hybridYearlyTotalCost }
      ] : [])
    ];
    
    setCalculations({
      pricing: currentPricing,
      calculationKey,
      processingScenario,
      recommendationDetails,
      validationWarnings,
      spilloverUnavailableReason: spilloverBreakdown.reason,
      spilloverBreakdown,
      monthlyStandardCost,
      enhancedPTUData,
      burstRatio,
      peakRatio,
      ptuVariance,
      calculatedPTU,
      ptuNeeded,
      isUsingMinimum,
      // Task 4: Manual PTU information
      manualPTU,
      manualPTUSource,
      monthlyTokens,
      monthlyPaygoCost,
      monthlyPtuCost,
      monthlyPtuHourlyCost,
      monthlyPtuReservationCost,
      yearlyReservationMonthly,
      monthlySavingsVsOnDemand,
      monthlyReservationDiscount,
      yearlyReservationDiscount,
      utilizationRate,
      // Task 6: Break-even analysis
      breakEvenAnalysis,
      costPer1MTokens,
      ptuCostEffectiveness,
      oneYearSavings,
      oneYearSavingsPercent,
      monthlySavings,
      burstFrequency, // FIXED: Dynamic burst frequency
      peakEfficiency, // FIXED: Dynamic peak efficiency
      recommendation,
      recommendationReason,
      recommendationIcon,
      usagePattern,
      hybridBasePTU,
      hybridOverflowCost,
      hybridBaseCost,
      hybridTotalCost,
      hybridYearlyBaseCost,
      hybridYearlyTotalCost,
      chartData,
      // Priority Processing
      isPrioritySupported,
      monthlyPriorityCost,
      priorityBreakdown,
      // Task 3: PAYG breakdown for detailed cost display
      paygoBreakdown,
      // Output token weighting metadata
      outputWeight,
      rawAvgTPM,
      weightedAvgTPM,
      normalizedAvgTPM,
      normalizedP99TPM,
      effectiveInputTPM,
      effectiveOutputTPM,
      tpmSource
    });

    // Add to input history after successful calculation (Enhancement #3)
    addToInputHistory();
    
    // Show success animation after calculation (Enhancement #5)
    setShowSuccessAnimation(true);
    setTimeout(() => setShowSuccessAnimation(false), 1500);
    
    // Announce completion to screen reader if accessibility enabled (Enhancement #10)
    if (accessibilityMode) {
      announceToScreenReader(`Calculation completed for ${selectedModel} in ${selectedRegion}`);
    }

        // Clear loading state
        setIsCalculating(false);
      } catch (error) {
        console.error('Calculation error:', error);
        setCalculations({
          calculationKey,
          exportError: 'Calculation failed. Please check your inputs.' 
        });
        setIsCalculating(false);
      }
    }, 100); // Small delay to allow UI to update

    return () => clearTimeout(calculateAsync);
  }, [formData, currentPricing, hasValidData, selectedModel, selectedDeployment, scenarioPricing, priorityPricing, processingInputs, optimizationInputs.isLatencyCritical, calculationKey]);

  // Pricing validation effect - temporarily disabled
  // Handle form input changes
  const handleInputChange = (field, value) => {
    let parsed = parseFloat(value);
    if (isNaN(parsed) || parsed < 0) parsed = 0;
    if (field === 'inputOutputRatio' || field === 'cacheRate') {
      parsed = Math.min(1, Math.max(0, parsed));
    }
    setFormData(prev => ({
      ...prev,
      [field]: parsed
    }));
  };

  // Handle custom pricing changes
  const handleCustomPricingChange = (field, value) => {
    setCustomPricing(prev => ({
      ...prev,
      [field]: value === '' ? '' : Math.max(0, parseFloat(value) || 0)
    }));
  };

  // Task 10: Export functionality handlers
  const buildExportReport = () => {
      if (!scenarioPricing.available || calculations.calculationKey !== calculationKey || !calculations.paygoBreakdown || isCalculating) {
        throw new Error('The selected processing scenario must be available and calculated before exporting.');
      }
      const reportData = {
        model: selectedModel,
        region: selectedRegion,
        deployment: selectedDeployment,
        ptuCount: calculations.ptuNeeded || 0,
        usageScenario: calculations.usagePattern || 'Unknown',
        throughputNeeded: calculations.normalizedAvgTPM || formData.avgTPM,
        ptuCostCalculation: {
          hourly: calculations.monthlyPtuHourlyCost / 730,
          monthly: calculations.monthlyPtuCost,
          yearly: calculations.yearlyReservationMonthly * 12,
          yearlyDiscount: currentPricing.officialPricing?.discount?.yearlyVsHourly || 0
        },
        paygCostCalculation: (() => {
          const bd = calculations.paygoBreakdown;
          return bd ? {
            pricing: bd.pricing,
            inputCost: bd.inputCost,
            outputCost: bd.outputCost,
            total: bd.totalCost,
            inputTokens: bd.breakdown?.inputTokens ?? formData.inputTokensMonthly,
            outputTokens: bd.breakdown?.outputTokens ?? formData.outputTokensMonthly,
            inputPricePerK: bd.breakdown?.inputRate ?? 0,
            outputPricePerK: bd.breakdown?.outputRate ?? 0
          } : {
            inputCost: 0, outputCost: 0, total: calculations.monthlyPaygoCost,
            inputTokens: formData.inputTokensMonthly, outputTokens: formData.outputTokensMonthly,
            inputPricePerK: 0, outputPricePerK: 0
          };
        })(),
        breakEvenAnalysis: calculations.breakEvenAnalysis || {},
        customPricing: { enabled: useCustomPricing },
        validationWarnings: calculations.validationWarnings || [],
        processingScenario: calculations.processingScenario,
        scenarioAnalysis: {
          monthlyStandardCost: calculations.monthlyStandardCost,
          monthlyPriorityCost: calculations.monthlyPriorityCost,
          hybridBasePTU: calculations.hybridBasePTU,
          hybridBaseCost: calculations.hybridBaseCost,
          hybridOverflowCost: calculations.hybridOverflowCost,
          hybridTotalCost: calculations.hybridTotalCost,
          hybridYearlyBaseCost: calculations.hybridYearlyBaseCost,
          hybridYearlyTotalCost: calculations.hybridYearlyTotalCost,
          spilloverUnavailableReason: calculations.spilloverUnavailableReason,
          recommendationDetails: calculations.recommendationDetails,
          monthlySavings: calculations.monthlySavings,
          yearlyReservationMonthly: calculations.yearlyReservationMonthly,
          monthlyPtuReservationCost: calculations.monthlyPtuReservationCost,
          breakEvenAnalysis: calculations.breakEvenAnalysis
        },
        outputWeighting: {
          outputWeight: calculations.outputWeight || 1,
          rawAvgTPM: calculations.rawAvgTPM,
          normalizedAvgTPM: calculations.normalizedAvgTPM,
          tpmSource: calculations.tpmSource,
          resolvedInputTPM: calculations.effectiveInputTPM,
          resolvedOutputTPM: calculations.effectiveOutputTPM
        }
      };
      
      return reportData;
  };

  const handleExportCSV = () => {
    try {
      exportService.generateReport(buildExportReport());
      exportService.downloadCSV();
    } catch (error) {
      console.error('Export CSV failed:', error);
      setCalculations(prev => ({
        ...prev, 
        exportError: error.message
      }));
    }
  };

  // Sync refs for keyboard shortcuts (refs declared earlier, functions defined above)
  React.useEffect(() => { handleExportCSVRef.current = handleExportCSV; });

  const handleExportJSON = () => {
    try {
      exportService.generateReport(buildExportReport());
      exportService.downloadJSON();
    } catch (error) {
      console.error('Export JSON failed:', error);
      setCalculations(prev => ({ 
        ...prev, 
        exportError: error.message
      }));
    }
  };

  // Task 9: External pricing update handler
  const handleUpdateExternalPricing = async () => {
    setIsLoadingExternalPricing(true);
    try {
      const updatedData = await externalPricingService.updatePricingData();
      setExternalPricingData(updatedData);
      
      const updateInfo = await externalPricingService.checkForUpdates();
      setPricingUpdateInfo(updateInfo);
      
      setCalculations(prev => ({ 
        ...prev, 
        exportError: null,
        updateSuccess: 'Pricing data updated successfully!' 
      }));
    } catch (error) {
      console.error('Failed to update pricing:', error);
      setCalculations(prev => ({ 
        ...prev, 
        exportError: 'Failed to update pricing data. Please try again.' 
      }));
    } finally {
      setIsLoadingExternalPricing(false);
    }
  };

  // Manual pricing validation handler - temporarily disabled
  // Load official pricing
  const loadOfficialPricing = () => {
    const pricing = getCurrentPricing(true);
    if (!hasTokenPricing(pricing.tokenPricing)) {
      setCalculations(prev => ({ ...prev, exportError: 'Official PAYGO pricing is unavailable for this deployment. Enter verified custom rates.' }));
      return;
    }
    setPricingStatus(prev => ({ ...prev, isLoading: true }));
    
    // Simulate API call
    setTimeout(() => {
      setCustomPricing({
        paygo_input: pricing.paygo_input,
        paygo_output: pricing.paygo_output,
        ptu_hourly: pricing.ptu_hourly,
        ptu_monthly: pricing.ptu_monthly,
        ptu_yearly: pricing.ptu_yearly
      });
      
      setPricingStatus(prev => ({
        ...prev,
        isLoading: false,
        lastRefreshed: new Date().toLocaleString()
      }));
    }, 1500);
  };

  // Models offered in the selector. Commercial regions list every model and flag the
  // combinations Microsoft doesn't list; Government regions show only what they have.
  const getAvailableModels = () =>
    Object.entries(ptuModels.ptu_supported_models)
      .filter(([id]) => !isGovernmentRegion(selectedRegion) || getProvisionedDeployments(selectedRegion, id).length > 0)
      .map(([id, model]) => ({ id, name: model.name }));

  const listedDeployments = getProvisionedDeployments(selectedRegion, selectedModel);
  const isListedForProvisioned = listedDeployments.includes(selectedDeployment);
  const retirementDate = enhancedModelConfig.models[selectedModel]?.retirement_date;

  const ZONE_LABELS = {
    US: 'North America', EU: 'Europe', APAC: 'Asia Pacific', CA: 'Canada', LATAM: 'South America',
    ME: 'Middle East', AF: 'Africa', USGov: 'US Government'
  };
  const getAvailableRegions = () =>
    Object.entries(getRegionsByZone()).map(([zone, regions]) => ({
      zone: ZONE_LABELS[zone] || zone,
      regions: regions.map(region => ({ id: region.code, name: region.displayName }))
    }));

  // KQL Query code - Dynamic based on selected model (with separate input/output TPM for output weighting)
  const kqlQuery = buildPtuSizingKql({
    outputWeight: getModelOutputWeight(),
    throughputPerPTU: getCurrentModelThroughput(),
    modelComment: `// Run this query in Azure Monitor Log Analytics for accurate capacity planning
// Model: ${selectedModel} | Output Weight: ${getModelOutputWeight()}x (1 output token = ${getModelOutputWeight()} input tokens toward utilization)`,
    detailedComments: true
  });

  // Copy KQL query to clipboard
  const copyKQLQuery = () => {
    navigator.clipboard.writeText(kqlQuery).catch(err => {
      console.error('Failed to copy KQL query:', err);
    });
  };

  return (
    <>
    {/* Qualification Wizard - shown to first-time visitors */}
    {showQualificationWizard && (
      <QualificationWizard
        onComplete={handleQualificationComplete}
        onSkip={handleQualificationSkip}
      />
    )}

    {!showQualificationWizard && (
    <div className="min-h-screen bg-gray-50 p-4">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <Card>
          <CardHeader className="text-center">
            <div className="flex items-center justify-between mb-2">
              <div /> {/* Spacer */}
              <div className="flex items-center gap-2">
                <Brain className="h-8 w-8 text-blue-600" />
                <CardTitle className="text-3xl font-bold text-blue-600">
                  Microsoft Foundry PTU Calculator
                </CardTitle>
              </div>
              {/* Accessibility Toggle */}
              <AccessibilityEnhancements 
                accessibilityMode={accessibilityMode}
                onToggleAccessibility={(enabled) => setAccessibilityMode(enabled)}
              />
            </div>
            <CardDescription className="text-lg">
              Optimize your Azure OpenAI costs by analyzing real usage patterns and comparing PAYGO, PTU, and hybrid pricing models
            </CardDescription>
            
            {/* Quick Action Buttons */}
            <div className="flex justify-center gap-3 mt-4">
              <Button 
                onClick={() => setShowQualificationWizard(true)}
                variant="outline"
                size="sm"
                className="border-green-300 text-green-700 hover:bg-green-50"
              >
                <HelpCircle className="h-4 w-4 mr-2" />
                Do I Need PTU?
              </Button>
              <Button 
                onClick={handleStartTour}
                variant="outline"
                size="sm"
              >
                <Target className="h-4 w-4 mr-2" />
                Quick Tour
              </Button>
            </div>
          </CardHeader>
        </Card>



        {/* Pricing Data Status */}
        <Card>
          <CardHeader className="cursor-pointer" onClick={() => setCollapsed(prev => ({...prev, pricingStatus: !prev.pricingStatus}))}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Info className="h-5 w-5 text-blue-600" />
                <CardTitle>Pricing Data Status</CardTitle>
              </div>
              <div className="flex items-center gap-3">
                {/* Live Pricing Status Indicator */}
                <div className="flex items-center gap-2">
                  {(() => {
                    // Determine pricing data status
                    const now = Date.now();
                    const timestamp = livePricingData?.timestamp ? new Date(livePricingData.timestamp).getTime() : null;
                    const isOld = timestamp && (now - timestamp) > 6 * 60 * 60 * 1000; // Older than 6 hours
                    const isPartial = livePricingData?.total_items < 100; // Less than 100 items suggests incomplete data
                    const isLive = livePricingData?.source === 'live';
                    const isSimulated = livePricingData?.source === 'live-simulated';
                    
                    if (isLive && !isOld && !isPartial) {
                      return (
                        <>
                          <div className="h-2 w-2 bg-green-500 rounded-full animate-pulse"></div>
                          <span className="text-sm font-medium text-green-700">Live Azure Pricing</span>
                        </>
                      );
                    } else if (isLive && isOld) {
                      return (
                        <>
                          <div className="h-2 w-2 bg-orange-500 rounded-full"></div>
                          <span className="text-sm font-medium text-orange-700">Outdated Pricing</span>
                        </>
                      );
                    } else if (isLive && isPartial) {
                      return (
                        <>
                          <div className="h-2 w-2 bg-yellow-500 rounded-full"></div>
                          <span className="text-sm font-medium text-yellow-700">Partial Pricing</span>
                        </>
                      );
                    } else if (isSimulated) {
                      return (
                        <>
                          <div className="h-2 w-2 bg-blue-500 rounded-full"></div>
                          <span className="text-sm font-medium text-blue-700">Development Mode</span>
                        </>
                      );
                    } else {
                      return (
                        <>
                          <div className="h-2 w-2 bg-amber-500 rounded-full"></div>
                          <span className="text-sm font-medium text-amber-700">Static Pricing</span>
                        </>
                      );
                    }
                  })()}
                </div>
                <Button 
                  variant="outline" 
                  size="sm" 
                  onClick={(e) => { e.stopPropagation(); refreshPricingData(); }}
                  disabled={pricingStatus.isLoading}
                >
                  <RefreshCw className={`h-4 w-4 mr-2 ${pricingStatus.isLoading ? 'animate-spin' : ''}`} />
                  Refresh Data
                </Button>
                <ChevronDown className={`h-5 w-5 transition-transform ${collapsed.pricingStatus ? '' : 'rotate-180'}`} />
              </div>
            </div>
            <CardDescription>
              {(() => {
                const now = Date.now();
                const timestamp = livePricingData?.timestamp ? new Date(livePricingData.timestamp).getTime() : null;
                const isOld = timestamp && (now - timestamp) > 6 * 60 * 60 * 1000;
                const isPartial = livePricingData?.total_items < 100;
                const isLive = livePricingData?.source === 'live';
                const isSimulated = livePricingData?.source === 'live-simulated';
                
                if (isLive && !isOld && !isPartial) {
                  return "Real-time pricing data from Azure API (prices.azure.com/api/retail/prices)";
                } else if (isLive && isOld) {
                  return "Azure API pricing data is outdated - click Refresh Data to update";
                } else if (isLive && isPartial) {
                  return "Partial Azure API pricing data available - some models may use fallback pricing";
                } else if (isSimulated) {
                  return "Static pricing data with periodic API validation";
                } else {
                  return "Static pricing data with periodic API validation";
                }
              })()}
            </CardDescription>
          </CardHeader>
          {!collapsed.pricingStatus && <CardContent>
            <div className="space-y-4">
              {/* Status Explanation */}
              <div className="bg-gray-50 rounded-lg p-3 text-sm">
                <div className="font-medium text-gray-700 mb-2">Pricing Status Guide:</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <div className="h-2 w-2 bg-green-500 rounded-full"></div>
                    <span><strong>Live:</strong> Current Azure API data</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="h-2 w-2 bg-orange-500 rounded-full"></div>
                    <span><strong>Outdated:</strong> Data older than 6 hours</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="h-2 w-2 bg-yellow-500 rounded-full"></div>
                    <span><strong>Partial:</strong> Incomplete API response</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="h-2 w-2 bg-amber-500 rounded-full"></div>
                    <span><strong>Static:</strong> Cached/fallback pricing</span>
                  </div>
                </div>
              </div>
              
              <div className="flex items-center gap-2">
                <CheckCircle className="h-4 w-4 text-green-600" />
                <span className="text-sm">
                  {pricingStatus.usingLiveData 
                    ? "Live pricing data from Azure API (prices.azure.com/api/retail/prices)" 
                    : "Static pricing data with periodic API validation"
                  }
                </span>
              </div>
              
              {currentPricing.pricingDiscrepancy?.hasDiscrepancy && (
                <div className="flex items-start gap-2 p-2 rounded-md text-xs bg-orange-50 border border-orange-200">
                  <AlertTriangle className="h-3 w-3 text-orange-600 flex-shrink-0 mt-0.5" />
                  <div>
                    <span className="font-medium text-orange-800">
                      Pricing Discrepancy Detected
                    </span>
                    <p className="text-orange-700 mt-1">
                      Live Azure API prices differ from cached values by {Math.max(currentPricing.pricingDiscrepancy.inputDiffPercent, currentPricing.pricingDiscrepancy.outputDiffPercent)}%.
                      Using live prices for calculations. Cached: ${currentPricing.pricingDiscrepancy.hardcoded.input}/M input, ${currentPricing.pricingDiscrepancy.hardcoded.output}/M output.
                      Live: ${currentPricing.pricingDiscrepancy.live.input}/M input, ${currentPricing.pricingDiscrepancy.live.output}/M output.
                    </p>
                  </div>
                </div>
              )}
              {currentPricing.tokenPricing?.source === 'live' && currentPricing.pricingDiscrepancy?.hasDiscrepancy === false && (
                <div className="flex items-center gap-2 p-2 rounded-md text-xs bg-green-50 border border-green-200">
                  <CheckCircle className="h-3 w-3 text-green-600" />
                  <span className="font-medium text-green-800">
                    Pricing Validated — live Azure API prices match cached values
                  </span>
                </div>
              )}
              
              <div className="text-sm text-gray-600">
                Last refreshed: {pricingStatus.lastRefreshed}
              </div>
            </div>
          </CardContent>}
        </Card>

        {/* Step 1: KQL Query */}
        <Card className="kql-model-section">
          <CardHeader className="cursor-pointer" onClick={() => setCollapsed(prev => ({...prev, kqlQuery: !prev.kqlQuery}))}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Target className="h-5 w-5 text-blue-600" />
                <CardTitle><Badge className="bg-blue-100 text-blue-800 mr-2">Step 1</Badge>Get Your Token Data</CardTitle>
              </div>
              <ChevronDown className={`h-5 w-5 transition-transform ${collapsed.kqlQuery ? '' : 'rotate-180'}`} />
            </div>
            <CardDescription>
              Select your model below and get a ready-to-run KQL query with the correct parameters
            </CardDescription>
          </CardHeader>
          {!collapsed.kqlQuery && <CardContent>
            <div id="model-selector" className="mb-4 p-4 bg-blue-50 border border-blue-200 rounded-lg">
              <Label htmlFor="kql-model" className="text-sm font-semibold text-blue-900 mb-2 block">
                Select your model to generate the KQL query
              </Label>
              <Select 
                value={selectedModel} 
                onValueChange={setSelectedModel}
                aria-label="Select model for KQL query"
              >
                <SelectTrigger id="kql-model" className="bg-white">
                  <SelectValue placeholder="Select a model" />
                </SelectTrigger>
                <SelectContent>
                  {getAvailableModels().map(model => (
                    <SelectItem key={model.id} value={model.id}>
                      {model.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="mt-2 flex items-center gap-4 text-xs text-blue-800">
                <span>Output Weight: <strong>{getModelOutputWeight()}×</strong></span>
                <span>Input TPM per PTU: <strong>{getCurrentModelThroughput().toLocaleString()}</strong></span>
                {retirementDate && <span data-testid="retirement-date">Scheduled retirement: <strong>{retirementDate}</strong></span>}
              </div>
            </div>

            <div className="bg-gray-900 text-gray-100 p-4 rounded-lg relative">
              <Button
                variant="outline"
                size="sm"
                className="absolute top-2 right-2 bg-gray-800 border-gray-600 text-gray-100 hover:bg-gray-700"
                onClick={copyKQLQuery}
              >
                <Copy className="h-4 w-4 mr-2" />
                Copy
              </Button>
              <pre className="text-sm overflow-x-auto pr-20">
                <code>{kqlQuery}</code>
              </pre>
            </div>
            
            <div className="mt-6 p-4 bg-gray-50 rounded-lg border border-gray-200">
              <h4 className="text-lg font-semibold text-gray-800 mb-4 flex items-center gap-2">
                <Target className="h-5 w-5 text-blue-600" />
                How to use this query:
              </h4>

              <div className="mb-4 p-3 bg-amber-50 border border-amber-200 rounded-lg">
                <p className="text-sm text-amber-800">
                  <strong>📋 New Foundry deployment?</strong> You must first configure diagnostic settings on your Foundry resource to send logs to a Log Analytics workspace.
                  {' '}<a href="https://learn.microsoft.com/en-us/azure/foundry/foundry-models/how-to/monitor-models#configure-diagnostic-settings" target="_blank" rel="noopener noreferrer" className="text-amber-700 underline font-medium">Follow the setup instructions on Microsoft Learn →</a>
                </p>
              </div>

              <ol className="space-y-3">
                <li className="flex items-start gap-3">
                  <span className="flex-shrink-0 w-6 h-6 bg-blue-600 text-white text-sm font-semibold rounded-full flex items-center justify-center">1</span>
                  <div>
                    <p className="font-medium text-gray-800">Navigate to your Azure Log Analytics workspace</p>
                    <p className="text-sm text-gray-600 mt-1">Access your workspace through the Azure portal</p>
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <span className="flex-shrink-0 w-6 h-6 bg-blue-600 text-white text-sm font-semibold rounded-full flex items-center justify-center">2</span>
                  <div>
                    <p className="font-medium text-gray-800">Paste and run the query above</p>
                    <p className="text-sm text-gray-600 mt-1">Copy the KQL query and execute it in your workspace</p>
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <span className="flex-shrink-0 w-6 h-6 bg-blue-600 text-white text-sm font-semibold rounded-full flex items-center justify-center">3</span>
                  <div>
                    <p className="font-medium text-gray-800">Review the query results</p>
                    <p className="text-sm text-gray-600 mt-1">The query will show results with AvgTPM, P99TPM, MaxTPM, and RecommendedPTU</p>
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <span className="flex-shrink-0 w-6 h-6 bg-blue-600 text-white text-sm font-semibold rounded-full flex items-center justify-center">4</span>
                  <div>
                    <p className="font-medium text-gray-800">Enter the RecommendedPTU value</p>
                    <p className="text-sm text-gray-600 mt-1">Note the "RecommendedPTU" value for your resource and enter it in the calculator below</p>
                  </div>
                </li>
              </ol>
              <div className="mt-6 flex justify-center">
                <div className="w-full flex justify-start">
                  <button
                    type="button"
                    onClick={() => setShowReadmeModal(true)}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-blue-100 hover:bg-blue-200 text-blue-800 font-semibold rounded-lg border border-blue-300 transition-colors duration-150"
                    style={{ textDecoration: 'none' }}
                  >
                    <Info className="h-5 w-5" />
                    Learn more about throughput per PTU & KQL Analysis
                  </button>
                </div>
      {/* Modal for README content */}
      <Modal
        isOpen={showReadmeModal}
        onClose={() => setShowReadmeModal(false)}
        title="Throughput per PTU & KQL Analysis"
      >
        <div className="space-y-4 text-sm text-gray-800 max-h-[60vh] overflow-y-auto">
          <h3 className="font-semibold text-base mb-2">Understanding Throughput per PTU & Output Weighting</h3>
          <p>
            Each model has a different <strong>throughput capacity per PTU</strong> (input tokens per minute per PTU) and an <strong>output token weight</strong> that reflects how much more capacity output tokens consume compared to input tokens. These values are published by Microsoft:
            <br />
            <a href="https://learn.microsoft.com/en-us/azure/foundry/openai/how-to/provisioned-throughput-sizing#latest-azure-openai-models" target="_blank" rel="noopener noreferrer" className="text-blue-700 underline">Latest Azure OpenAI Models – Provisioned Throughput Table</a>
          </p>

          <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
            <h4 className="font-semibold text-blue-800 mb-1">How Output Weighting Works</h4>
            <p className="text-blue-700">
              PTU capacity is measured in <em>input</em> tokens per minute. Output tokens consume more capacity, so they are weighted:
            </p>
            <p className="text-blue-900 font-mono mt-1 text-center">
              Normalized TPM = Uncached Input + (Cached Weight × Cached Input) + (Output Weight × Output)
            </p>
            <p className="text-blue-700 mt-1">
              For example, with GPT-4.1 (weight 4×), producing 100 output tokens uses the same PTU capacity as 400 input tokens.
              Cached input consumes no capacity up to GPT-5.6 and on non-OpenAI models. On GPT-6 it consumes 0.1 of an input token, and 0.05 from GPT-6.1 on.
            </p>
          </div>

          <h4 className="font-semibold text-base mt-4 mb-2">All PTU-Supported Models</h4>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-gray-100">
                  <th className="border border-gray-300 px-2 py-1 text-left">Model</th>
                  <th className="border border-gray-300 px-2 py-1 text-right">Input TPM / PTU</th>
                  <th className="border border-gray-300 px-2 py-1 text-right">Output Weight</th>
                  <th className="border border-gray-300 px-2 py-1 text-right">Cached Input Weight</th>
                  <th className="border border-gray-300 px-2 py-1 text-left">Source</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(enhancedModelConfig.models).filter(([id]) => ptuModels.ptu_supported_models[id]).map(([id, m]) => (
                  <tr key={id} className={id === selectedModel ? 'bg-blue-50 font-semibold' : ''}>
                    <td className="border border-gray-300 px-2 py-1">{m.name || id}{id === selectedModel ? ' ✓' : ''}</td>
                    <td className="border border-gray-300 px-2 py-1 text-right">
                      {m.throughput_per_ptu?.toLocaleString()}
                      {m.deployments.dataZone?.throughput_per_ptu ? ` (Data Zone: ${m.deployments.dataZone.throughput_per_ptu.toLocaleString()})` : ''}
                    </td>
                    <td className="border border-gray-300 px-2 py-1 text-right">{m.output_weight}×</td>
                    <td className="border border-gray-300 px-2 py-1 text-right">{m.cached_input_weight}×</td>
                    <td className="border border-gray-300 px-2 py-1 text-xs text-gray-500">{m.output_weight_source || 'MS Learn'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-gray-500 mt-1">
            Your selected model (<strong>{selectedModel}</strong>) is highlighted. Values sourced from{' '}
            <a href="https://learn.microsoft.com/en-us/azure/foundry/openai/how-to/provisioned-throughput-sizing" target="_blank" rel="noopener noreferrer" className="text-blue-600 underline">Microsoft Learn</a>.
            {' '}If you spot discrepancies, please <a href="https://github.com/ricmmartins/azureptucalc/issues" target="_blank" rel="noopener noreferrer" className="text-blue-600 underline">open an issue</a>.
          </p>

          </div>
      </Modal>
              </div>
            </div>

            <Alert className="mt-6 border-blue-200 bg-blue-50">
              <AlertDescription>
                <div className="space-y-4">
                  <h4 className="text-lg font-semibold text-blue-800 mb-3">Query Features & Benefits</h4>
                  
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-3">
                      <div className="bg-white p-3 rounded-lg border border-blue-200">
                        <h5 className="font-semibold text-blue-700 mb-1">Fine-grained binning</h5>
                        <p className="text-sm text-blue-600">Aggregates token counts per minute to expose bursts and usage patterns.</p>
                      </div>
                      
                      <div className="bg-white p-3 rounded-lg border border-blue-200">
                        <h5 className="font-semibold text-blue-700 mb-1">Peak statistics</h5>
                        <p className="text-sm text-blue-600">Captures max / P99 tokens-per-minute (TPM) to size for bursts effectively.</p>
                      </div>
                    </div>
                    
                    <div className="space-y-3">
                      <div className="bg-white p-3 rounded-lg border border-blue-200">
                        <h5 className="font-semibold text-blue-700 mb-1">Dual PTU estimate</h5>
                        <p className="text-sm text-blue-600">Computes PTUs from both average and peak, provisioning to the higher value.</p>
                      </div>
                      
                      <div className="bg-white p-3 rounded-lg border border-blue-200">
                        <h5 className="font-semibold text-blue-700 mb-1">RecommendedPTU</h5>
                        <p className="text-sm text-blue-600">The optimal value to cover bursts without large over-allocation.</p>
                      </div>
                    </div>
                  </div>
                </div>
              </AlertDescription>
            </Alert>
          </CardContent>}
        </Card>

        {/* Alternative: No Log Analytics Section */}
        <Card className="border-amber-200 bg-amber-50">
          <CardHeader className="cursor-pointer" onClick={() => setCollapsed(prev => ({...prev, noLogAnalytics: !prev.noLogAnalytics}))}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Info className="h-5 w-5 text-amber-600" />
                <CardTitle className="text-amber-800">Alternative: Don't Have Log Analytics?</CardTitle>
              </div>
              <ChevronDown className={`h-5 w-5 transition-transform ${collapsed.noLogAnalytics ? '' : 'rotate-180'}`} />
            </div>
            <CardDescription className="text-amber-700">
              You can still use this calculator! Here's how to estimate your usage without KQL data.
            </CardDescription>
          </CardHeader>
          {!collapsed.noLogAnalytics && <CardContent>
            <div className="space-y-4">
              <Alert className="border-amber-300 bg-amber-100">
                <AlertDescription className="text-amber-800">
                  <strong>Minimum Information Needed:</strong> Just your estimated monthly token usage or API call volume.
                </AlertDescription>
              </Alert>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <h4 className="font-medium text-amber-800 mb-2">📊 Estimation Methods:</h4>
                  <ul className="space-y-2 text-sm text-amber-700">
                    <li><strong>• API Bills:</strong> Check your current Azure OpenAI monthly costs</li>
                    <li><strong>• Usage Logs:</strong> Review your application's API call frequency</li>
                    <li><strong>• Business Metrics:</strong> Estimate based on users, requests, or documents processed</li>
                    <li><strong>• Conservative Estimate:</strong> Start with lower numbers and adjust upward</li>
                  </ul>
                </div>
                
                <div>
                  <h4 className="font-medium text-amber-800 mb-2">🎯 Quick Estimation Guide:</h4>
                  <div className="space-y-2 text-sm text-amber-700">
                    <div><strong>Light Usage:</strong> 1,000-10,000 TPM (small apps, prototypes)</div>
                    <div><strong>Medium Usage:</strong> 10,000-50,000 TPM (production apps, moderate scale)</div>
                    <div><strong>Heavy Usage:</strong> 50,000+ TPM (enterprise, high-volume applications)</div>
                  </div>
                </div>
              </div>

              <div className="bg-white p-4 rounded-lg border border-amber-200">
                <h4 className="font-medium text-amber-800 mb-2">💡 How to Proceed:</h4>
                <ol className="list-decimal list-inside space-y-1 text-sm text-amber-700">
                  <li>Estimate your <strong>average input and output tokens per minute</strong> separately</li>
                  <li>Enter them in "Avg Input (Prompt) TPM" and "Avg Output (Completion) TPM" below. The calculator applies the output weight</li>
                  <li>For bursts, compute input + ({getModelOutputWeight()} × output), multiply by 2-5x depending on your spikes, and enter it in "P99 TPM"</li>
                  <li>Leave the PTU fields at 0: the calculator sizes for the higher of average and P99</li>
                  <li>Adjust "Monthly Active Minutes" based on your actual usage hours</li>
                </ol>
              </div>

              <Alert className="border-blue-300 bg-blue-50 flex items-center gap-2">
                <CheckCircle className="h-5 w-5 text-blue-600 flex-shrink-0" />
                <AlertDescription className="text-blue-800 ml-1">
                  <strong>Pro Tip:</strong> Start conservative with your estimates. You can always scale up PTU reservations later, but it's harder to scale down.
                </AlertDescription>
              </Alert>
            </div>
          </CardContent>}
        </Card>

        {/* Step 2: Configuration */}
        <Card className="region-model-section">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Globe className="h-5 w-5 text-blue-600" />
              <CardTitle><Badge className="bg-blue-100 text-blue-800 mr-2">Step 2</Badge>Configure Your Deployment</CardTitle>
            </div>
            <CardDescription>
              Select your Azure region and deployment type for accurate pricing
            </CardDescription>
          </CardHeader>
          <CardContent>
            {/* Deployment Type Selection */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
              <Card className={`cursor-pointer border-2 ${selectedDeployment === 'global' ? 'border-blue-500 bg-blue-50' : 'border-gray-200'}`} onClick={() => setSelectedDeployment('global')}>
                <CardContent className="p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <Globe className="h-5 w-5 text-blue-600" />
                    <h3 className="font-medium">Global Deployment</h3>
                  </div>
                  <p className="text-sm text-gray-600">Multi-region deployment with automatic failover and load balancing.</p>
                  <p className="text-sm text-gray-600 mt-1">Best for high availability and global reach.</p>
                  <p className="text-sm text-gray-600 mt-1">Traffic is routed to the best available region automatically.</p>
                </CardContent>
              </Card>
              
              <Card className={`${offeredDeployments.dataZone ? 'cursor-pointer' : 'cursor-not-allowed opacity-50'} border-2 ${selectedDeployment === 'dataZone' ? 'border-green-500 bg-green-50' : 'border-gray-200'}`} aria-disabled={!offeredDeployments.dataZone} onClick={() => offeredDeployments.dataZone && setSelectedDeployment('dataZone')}>
                <CardContent className="p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <Shield className="h-5 w-5 text-green-600" />
                    <h3 className="font-medium">Data Zone Deployment</h3>
                  </div>
                  <p className="text-sm text-gray-600">Geographic-based deployment (US, EU, or APAC) for data residency.</p>
                  <p className="text-sm text-gray-600 mt-1">Ideal for compliance requirements.</p>
                  <p className="text-sm text-gray-600 mt-1">Data is processed inside the selected zone for regulatory compliance.</p>
                </CardContent>
              </Card>
              
              <Card className={`${offeredDeployments.regional ? 'cursor-pointer' : 'cursor-not-allowed opacity-50'} border-2 ${selectedDeployment === 'regional' ? 'border-orange-500 bg-orange-50' : 'border-gray-200'}`} aria-disabled={!offeredDeployments.regional} onClick={() => offeredDeployments.regional && setSelectedDeployment('regional')}>
                <CardContent className="p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <MapPin className="h-5 w-5 text-orange-600" />
                    <h3 className="font-medium">Regional Deployment</h3>
                  </div>
                  <p className="text-sm text-gray-600">Local region deployment, in the regions where the model is offered.</p>
                  <p className="text-sm text-gray-600 mt-1">Optimal for latency-sensitive applications.</p>
                  <p className="text-sm text-gray-600 mt-1">Processing occurs in a single region for fastest response times.</p>
                </CardContent>
              </Card>
            </div>

            {/* Official PTU Pricing Section */}
            <Card className="mb-6">
              <CardHeader>
                <div className="flex items-center gap-2">
                  <CheckCircle className="h-5 w-5 text-green-600" />
                  <CardTitle className="text-lg">Official PTU Pricing Loaded</CardTitle>
                </div>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
                  <div>
                    <Label htmlFor="region">Azure Region</Label>
                    <Select 
                      value={selectedRegion} 
                      onValueChange={setSelectedRegion}
                      aria-label="Select Azure region for deployment"
                      aria-describedby="region-help"
                    >
                      <SelectTrigger id="region">
                        <SelectValue placeholder="Select a region" />
                      </SelectTrigger>
                      <SelectContent>
                        {getAvailableRegions().map(zone => (
                          zone.regions.length > 0 && (
                            <div key={zone.zone}>
                              <div className="px-2 py-1 text-xs font-semibold text-gray-500 uppercase tracking-wide bg-gray-100">
                                {zone.zone}
                              </div>
                              {zone.regions.map(region => (
                                <SelectItem key={region.id} value={region.id}>
                                  <div className="flex items-center justify-between w-full">
                                    <span>{region.name}</span>
                                  </div>
                                </SelectItem>
                              ))}
                            </div>
                          )
                        ))}
                      </SelectContent>
                    </Select>
                    <p id="region-help" className="text-xs text-gray-500 mt-1">
                      Choose the Azure region for deployment and pricing
                    </p>
                  </div>

                  <div>
                    <Label>Model</Label>
                    <div className="flex items-center gap-2 mt-1 p-2 bg-gray-50 border border-gray-200 rounded-md">
                      <Badge className="bg-blue-100 text-blue-800">{enhancedModelConfig.models[selectedModel]?.name || selectedModel}</Badge>
                      <button
                        type="button"
                        onClick={() => document.getElementById('model-selector')?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
                        className="text-xs text-blue-600 hover:text-blue-800 underline ml-auto"
                      >
                        Change in Step 1 ↑
                      </button>
                    </div>
                    <p id="model-help" className="text-xs text-gray-500 mt-1">
                      Model is selected in Step 1 above. Output Weight: {getModelOutputWeight()}× | Input TPM/PTU: {getCurrentModelThroughput().toLocaleString()}
                    </p>
                  </div>

                  <div>
                    <Label htmlFor="deployment">Deployment Type</Label>
                    <Select value={selectedDeployment} onValueChange={setSelectedDeployment}>
                      <SelectTrigger id="deployment">
                        <SelectValue placeholder="Select deployment type" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="global">
                          <div className="flex items-center gap-2">
                            <Globe className="h-4 w-4" />
                            Global Deployment
                          </div>
                        </SelectItem>
                        <SelectItem value="dataZone" disabled={!offeredDeployments.dataZone}>
                          <div className="flex items-center gap-2">
                            <Shield className="h-4 w-4" />
                            Data Zone Deployment
                          </div>
                        </SelectItem>
                        <SelectItem value="regional" disabled={!offeredDeployments.regional}>
                          <div className="flex items-center gap-2">
                            <MapPin className="h-4 w-4" />
                            Regional Deployment
                          </div>
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {(!offeredDeployments.dataZone || !offeredDeployments.regional) && (
                  <p className="mb-4 text-sm text-gray-600" data-testid="deployment-note">
                    {enhancedModelConfig.models[selectedModel]?.name || selectedModel} is offered as provisioned only
                    for: {Object.keys(offeredDeployments).map(d => DEPLOYMENT_LABELS[d]).join(', ')}.
                  </p>
                )}

                {!isListedForProvisioned && (
                  <Alert className="mb-4 border-amber-300 bg-amber-50" data-testid="availability-warning">
                    <AlertTriangle className="h-4 w-4 text-amber-600" />
                    <AlertDescription className="text-amber-900">
                      <p>
                        Microsoft doesn't list {enhancedModelConfig.models[selectedModel]?.name || selectedModel} for {DEPLOYMENT_LABELS[selectedDeployment]} provisioned
                        deployments in {REGION_MODEL_AVAILABILITY[selectedRegion]?.displayName || selectedRegion}.
                        {listedDeployments.length > 0 && ` Listed here: ${listedDeployments.map(d => DEPLOYMENT_LABELS[d]).join(', ')}.`}
                        {(() => {
                          const regions = getRegionsForDeployment(selectedModel, selectedDeployment);
                          return regions.length > 0
                            ? ` ${DEPLOYMENT_LABELS[selectedDeployment]} is listed in: ${regions.join(', ')}.`
                            : ` No region lists it for ${DEPLOYMENT_LABELS[selectedDeployment]} yet.`;
                        })()}
                        {' '}<a className="underline" href={AVAILABILITY_SOURCE} target="_blank" rel="noopener noreferrer">Region availability</a> (reviewed {AVAILABILITY_REVIEWED_AT}).
                      </p>
                    </AlertDescription>
                  </Alert>
                )}

                {/* Government Region Notice */}
                {isGovernmentRegionSelected && (
                  <Alert className="border-blue-200 bg-blue-50 flex items-center gap-2">
                    <Shield className="h-4 w-4 text-blue-600 flex-shrink-0" />
                    <AlertDescription className="text-blue-800">
                      <div className="flex items-center gap-2">
                        <strong>Government Region Selected</strong>
                        <Badge variant="secondary" className="bg-blue-100 text-blue-800">USGov Cloud</Badge>
                      </div>
                      <p className="text-blue-700 mt-1">
                        You've selected a US Government region ({selectedRegion}).
                        Unless marked Live, the prices shown here are commercial-cloud rates. Enter your Government rates in "Custom Pricing" below.
                      </p>
                      <div className="text-sm text-blue-600 mt-1">
                        <strong>Available Models:</strong> This region supports a limited set of models optimized for government workloads.
                      </div>
                    </AlertDescription>
                  </Alert>
                )}

                {/* Current Model Pricing Display */}
                <Card className={paygoAvailable ? "bg-green-50 border-green-200" : "bg-amber-50 border-amber-200"}>
                  <CardContent className="p-4">
                    <div className="flex items-center gap-2 mb-2">
                      <h3 className="font-medium text-green-800">
                        {(enhancedModelConfig.models[selectedModel]?.name || selectedModel).toUpperCase()} - {useCustomPricing ? 'Custom Pricing' : paygoAvailable ? 'Published Pricing Available' : 'PAYGO Pricing Unavailable'}
                      </h3>
                      <Badge variant="default" className={paygoAvailable ? "bg-green-600" : "bg-amber-600"}>
                        {useCustomPricing ? 'Custom' : !paygoAvailable ? 'Incomplete' : currentPricing.tokenPricing.source === 'live' ? 'Live' : 'Published'}
                      </Badge>
                    </div>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                      <div>
                        <strong>Deployment Type:</strong> {selectedDeployment === 'dataZone' ? 'Data Zone' : selectedDeployment === 'regional' ? 'Regional' : 'Global'}
                      </div>
                      <div>
                        <strong>PAYGO:</strong> {paygoAvailable ? `$${currentPricing.paygo_input}/1M input tokens` : 'Unavailable'}
                      </div>
                      <div>
                        <strong>PTU Hourly:</strong> ${currentPricing.ptu_hourly}/hour per PTU
                      </div>
                      <div>
                        <strong>Output tokens:</strong> {paygoAvailable ? `$${currentPricing.paygo_output}/1M` : 'Unavailable'} ({selectedDeployment === 'dataZone' ? 'Data Zone' : selectedDeployment === 'regional' ? 'Regional' : 'Global'} deployment)
                      </div>
                      {currentPricing.tokenPricing.context === 'short' && !useCustomPricing && (
                        <p className="text-sm mt-2">
                          Short-context, standard PAYGO list prices (USD).
                          {currentPricing.tokenPricing.cachedInput > 0 && ` Cached input: $${currentPricing.tokenPricing.cachedInput}/1M, applied through the Prompt Cache Hit Rate.`}
                          {' '}Long context, cache writes, and Priority Processing are not included in these Standard rates.
                          The processing controls below apply Priority rates separately.
                          {' '}<a className="underline" href={currentPricing.tokenPricing.sourceUrl} target="_blank" rel="noopener noreferrer">Azure pricing source</a>
                          {currentPricing.tokenPricing.source === 'published'
                            ? ` (reviewed ${currentPricing.tokenPricing.verifiedAt} against the Azure Retail Prices API).`
                            : ' (current rates supplied by Azure Retail Prices API).'}
                        </p>
                      )}
                      {!paygoAvailable && (
                        <p role="alert" className="text-sm text-amber-900 mt-2">
                          No complete PAYGO rate is available for this model and deployment.
                          Enter verified Standard rates in Custom Pricing, or select 100% Priority below if available.
                          No prices from another model or deployment will be substituted.
                        </p>
                      )}
                    </div>
                    
                    {/* TASK 2: Official PTU Pricing Structure Display */}
                    {currentPricing.officialPricing && (
                      <div className="mt-4 p-3 bg-blue-50 rounded-lg border border-blue-200">
                        <h4 className="font-medium text-blue-800 mb-2 flex items-center gap-2">
                          <DollarSign className="h-4 w-4" />
                          Official PTU Pricing Structure (US$1/PTU-hour base)
                        </h4>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
                          <div>
                            <strong>Monthly Reservation:</strong> ${currentPricing.ptu_monthly}/PTU/mo
                            <div className="text-xs text-blue-600">{currentPricing.officialPricing?.discount?.monthlyVsHourly ?? 64}% off on-demand (${(currentPricing.ptu_hourly * 730).toFixed(0)}/mo)</div>
                          </div>
                          <div>
                            <strong>1-Year Reservation:</strong> ${currentPricing.ptu_yearly}/PTU/year
                            <div className="text-xs text-blue-600">{currentPricing.officialPricing?.discount?.yearlyVsHourly ?? 70}% off on-demand (${(currentPricing.ptu_yearly / 12).toFixed(0)}/mo)</div>
                          </div>
                          <div>
                            <strong>Deployment Multiplier:</strong> {currentPricing.officialPricing?.multipliers?.deployment || 1}x
                            <div className="text-xs text-blue-600">{selectedRegion.toUpperCase()} / {selectedDeployment}</div>
                          </div>
                        </div>
                        <div className="mt-2 text-xs text-blue-700">
                          💡 <strong>Discount Transparency:</strong> 1-Year reservations provide {currentPricing.officialPricing?.discount?.yearlyVsHourly ?? 70}% savings vs on-demand hourly, and {currentPricing.officialPricing?.discount?.yearlyVsMonthly ?? 15}% savings vs monthly reservation
                        </div>
                      </div>
                    )}
                    
                    <p className="text-sm text-green-700 mt-2">
                      Published prices can be loaded into the custom pricing fields below when available.
                    </p>
                  </CardContent>
                </Card>

                <div className="flex gap-4 mt-4">
                  <Button 
                    onClick={loadOfficialPricing}
                    disabled={pricingStatus.isLoading || !hasTokenPricing(getCurrentPricing(true).tokenPricing)}
                    className="bg-gray-800 hover:bg-gray-700"
                  >
                    {pricingStatus.isLoading ? (
                      <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                    ) : (
                      <Download className="h-4 w-4 mr-2" />
                    )}
                    Load Official Pricing
                  </Button>
                </div>

                <Alert className="mt-4">
                  <Info className="h-4 w-4" />
                  <AlertDescription>
                    <strong>Minimum PTU Requirements:</strong> Minimum purchase per model. Azure uses minimums to ensure efficient capacity allocation and cost-effective service delivery. If your RecommendedPTU from KQL is below the minimum, you'll still pay the minimum but benefit from extra burst headroom.
                  </AlertDescription>
                </Alert>

                {/* Task 7: Enhanced Custom Pricing Toggle with better labeling */}
                <div className="flex items-center gap-2 mt-4 custom-pricing-section">
                  <input
                    type="checkbox"
                    id="customPricing"
                    checked={useCustomPricing}
                    onChange={(e) => {
                      if (e.target.checked && customPricing.paygo_input === '' && customPricing.paygo_output === '') {
                        setCustomPricing({
                          paygo_input: currentPricing.paygo_input ?? '',
                          paygo_output: currentPricing.paygo_output ?? '',
                          ptu_hourly: currentPricing.ptu_hourly,
                          ptu_monthly: currentPricing.ptu_monthly,
                          ptu_yearly: currentPricing.ptu_yearly
                        });
                      }
                      setUseCustomPricing(e.target.checked);
                    }}
                    className="rounded"
                  />
                  <Label htmlFor="customPricing" className="text-red-600">
                    Use Custom Pricing
                    <TooltipIcon term="custom-pricing" />
                  </Label>
                </div>
                
                {/* Task 7: Enhanced help text for custom pricing */}
                <Alert className="mt-2 border-red-200 bg-red-50">
                  <Info className="h-4 w-4" />
                  <AlertDescription className="text-red-700">
                    <strong>Custom Pricing:</strong> Enter your negotiated rates or verified prices when published rates are unavailable.
                    Custom token rates apply to Standard processing only. Priority uses published rates.
                    Cost comparisons and exports use the selected mix of those two sources.
                  </AlertDescription>
                </Alert>

                {/* Task 7: Enhanced Custom Pricing Inputs with defaults and descriptions */}
                {useCustomPricing && (
                  <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mt-4 p-4 bg-red-50 border border-red-200 rounded-lg">
                    <div>
                      <Label htmlFor="customStandardInput" className="text-sm font-medium">Standard Input ($/1M tokens)</Label>
                      <Input
                        id="customStandardInput"
                        type="number"
                        step="0.01"
                        value={customPricing.paygo_input ?? ''}
                        onChange={(e) => handleCustomPricingChange('paygo_input', e.target.value)}
                        placeholder={getTokenPricing(selectedModel, selectedDeployment).input?.toString() ?? 'Enter verified rate'}
                      />
                      <p className="text-xs text-red-600 mt-1">Published: {getTokenPricing(selectedModel, selectedDeployment).available ? `$${getTokenPricing(selectedModel, selectedDeployment).input}/M` : 'Unavailable'}</p>
                    </div>
                    <div>
                      <Label htmlFor="customStandardOutput" className="text-sm font-medium">Standard Output ($/1M tokens)</Label>
                      <Input
                        id="customStandardOutput"
                        type="number"
                        step="0.01"
                        value={customPricing.paygo_output ?? ''}
                        onChange={(e) => handleCustomPricingChange('paygo_output', e.target.value)}
                        placeholder={getTokenPricing(selectedModel, selectedDeployment).output?.toString() ?? 'Enter verified rate'}
                      />
                      <p className="text-xs text-red-600 mt-1">Published: {getTokenPricing(selectedModel, selectedDeployment).available ? `$${getTokenPricing(selectedModel, selectedDeployment).output}/M` : 'Unavailable'}</p>
                    </div>
                    <div>
                      <Label className="text-sm font-medium">PTU Hourly ($/hour)</Label>
                      <Input
                        type="number"
                        step="0.01"
                        value={customPricing.ptu_hourly}
                        onChange={(e) => handleCustomPricingChange('ptu_hourly', e.target.value)}
                        placeholder="1.00"
                      />
                      <p className="text-xs text-red-600 mt-1">Official: $1.00/hour base</p>
                    </div>
                    <div>
                      <Label className="text-sm font-medium">PTU Monthly ($/month)</Label>
                      <Input
                        type="number"
                        step="1"
                        value={customPricing.ptu_monthly}
                        onChange={(e) => handleCustomPricingChange('ptu_monthly', e.target.value)}
                        placeholder="260"
                      />
                      <p className="text-xs text-red-600 mt-1">Published: ${getCurrentPricing(true).ptu_monthly}/month (monthly reservation)</p>
                    </div>
                    <div>
                      <Label className="text-sm font-medium">PTU Yearly ($/year)</Label>
                      <Input
                        type="number"
                        step="1"
                        value={customPricing.ptu_yearly}
                        onChange={(e) => handleCustomPricingChange('ptu_yearly', e.target.value)}
                        placeholder="2652"
                      />
                      <p className="text-xs text-red-600 mt-1">Published: ${getCurrentPricing(true).ptu_yearly}/year (1-year reservation)</p>
                    </div>
                    
                    {/* Task 7: Reset button for custom pricing */}
                    <div className="col-span-full">
                      <Button 
                        variant="outline" 
                        disabled={!getTokenPricing(selectedModel, selectedDeployment).available}
                        onClick={() => {
                          const official = calculateOfficialPTUPricing(selectedRegion, selectedDeployment);
                          const tokens = getTokenPricing(selectedModel, selectedDeployment);
                          setCustomPricing({
                            paygo_input: tokens.input,
                            paygo_output: tokens.output,
                            ptu_hourly: official.hourly,
                            ptu_monthly: official.reservationMonthly || 260,
                            ptu_yearly: official.yearly || 2652
                          });
                        }}
                        className="mt-2"
                      >
                        Reset to Official Pricing
                      </Button>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Usage Input Method Guide */}
            <Alert className="my-6 border-indigo-200 bg-indigo-50">
              <AlertDescription className="text-indigo-800">
                <div className="flex items-start gap-3">
                  <div className="flex-shrink-0 w-8 h-8 bg-indigo-100 rounded-full flex items-center justify-center">
                    <span className="text-indigo-600 font-bold text-sm">?</span>
                  </div>
                  <div className="space-y-2">
                    <div className="font-semibold text-gray-800 mb-1">📊 Choose Your Input Method:</div>
                    <div className="grid md:grid-cols-2 gap-4 text-sm">
                      <div className="bg-indigo-50 p-3 rounded border-2 border-indigo-300 border-l-4 border-l-indigo-500">
                        <div className="font-medium text-indigo-700 mb-1">🔍 Method A: Azure Log Analytics</div>
                        <div className="text-indigo-600">Use the <span className="font-semibold">indigo fields</span> below (from KQL queries)</div>
                      </div>
                      <div className="bg-orange-50 p-3 rounded border-2 border-orange-300 border-l-4 border-l-orange-500">
                        <div className="font-medium text-orange-700 mb-1">🎯 Method B: Direct Token Counts</div>
                        <div className="text-orange-600">Skip to the <span className="font-semibold">orange section</span> below</div>
                      </div>
                    </div>
                  </div>
                </div>
              </AlertDescription>
            </Alert>

            {/* KQL Input Fields — Method A (Indigo) */}
            <div className="border-2 border-indigo-200 rounded-lg p-5 bg-indigo-50/30 mt-2">
              <h4 className="text-sm font-semibold text-indigo-700 mb-4 flex items-center gap-2">
                <Search className="h-4 w-4" />
                Method A: KQL / TPM Input Fields
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 usage-inputs-section">
              <div>
                <Label htmlFor="avgTPM">
                  Average TPM (from KQL)
                  <TooltipIcon term="tpm" />
                </Label>
                {enableSmartInputs ? (
                  <SmartNumberInput
                    id="avgTPM"
                    value={formData.avgTPM}
                    onChange={(value) => handleInputChange('avgTPM', value)}
                    placeholder="0"
                    formatType="number"
                    validationRules={{ min: 0, max: 1000000 }}
                    helpText="AvgTPM from your KQL query results"
                  />
                ) : (
                  <Input
                    id="avgTPM"
                    type="number"
                    value={formData.avgTPM}
                    onChange={(e) => handleInputChange('avgTPM', e.target.value)}
                    placeholder="0"
                  />
                )}
                <p className="text-sm text-gray-600 mt-1">AvgTPM from your KQL query results (output-weighted)</p>
              </div>
              <div>
                <Label htmlFor="p99TPM">
                  P99 TPM (from KQL)
                  <TooltipIcon term="p99" />
                </Label>
                {enableSmartInputs ? (
                  <SmartNumberInput
                    id="p99TPM"
                    value={formData.p99TPM}
                    onChange={(value) => handleInputChange('p99TPM', value)}
                    placeholder="0"
                    formatType="number"
                    validationRules={{ min: 0, max: 2000000 }}
                    helpText="P99TPM - shows burst patterns"
                  />
                ) : (
                  <Input
                    id="p99TPM"
                    type="number"
                    value={formData.p99TPM}
                    onChange={(e) => handleInputChange('p99TPM', e.target.value)}
                    placeholder="0"
                  />
                )}
                <p className="text-sm text-gray-600 mt-1">P99TPM - output-weighted peak, used for sizing</p>
              </div>
              <div>
                <Label htmlFor="maxTPM">Max TPM (from KQL)</Label>
                <Input
                  id="maxTPM"
                  type="number"
                  value={formData.maxTPM}
                  onChange={(e) => handleInputChange('maxTPM', e.target.value)}
                  placeholder="0"
                />
                <p className="text-sm text-gray-600 mt-1">MaxTPM - absolute peak usage</p>
              </div>
              </div>

              {/* Output Token Weighting Info + Separate Input/Output TPM */}
              <div className="mt-4 p-4 border border-indigo-200 bg-indigo-50 rounded-lg">
                <div className="flex items-start gap-2 mb-3">
                  <Info className="h-5 w-5 mt-0.5 text-indigo-600 flex-shrink-0" />
                  <div className="text-indigo-800">
                    <div className="font-medium mb-1">⚖️ Output Token Weighting: {enhancedModelConfig.models[selectedModel]?.name || selectedModel} = {getModelOutputWeight()}× output weight</div>
                    <div className="text-sm">
                      For this model, <strong>1 output token counts as {getModelOutputWeight()} input tokens</strong> toward PTU utilization.
                      {tpmSourceLabel()}
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-3">
                  <div>
                    <Label htmlFor="avgInputTPM" className="text-indigo-700">Avg Input (Prompt) TPM</Label>
                    <Input
                      id="avgInputTPM"
                      type="number"
                      value={formData.avgInputTPM}
                      onChange={(e) => handleInputChange('avgInputTPM', e.target.value)}
                      placeholder="0"
                      className="border-indigo-300"
                    />
                    <p className="text-sm text-gray-600 mt-1">AvgInputTPM from updated KQL query</p>
                  </div>
                  <div>
                    <Label htmlFor="avgOutputTPM" className="text-indigo-700">Avg Output (Completion) TPM</Label>
                    <Input
                      id="avgOutputTPM"
                      type="number"
                      value={formData.avgOutputTPM}
                      onChange={(e) => handleInputChange('avgOutputTPM', e.target.value)}
                      placeholder="0"
                      className="border-indigo-300"
                    />
                    <p className="text-sm text-gray-600 mt-1">AvgOutputTPM from updated KQL query</p>
                  </div>
                </div>
                {formData.avgTPM > 0 && formData.avgInputTPM === 0 && formData.avgOutputTPM === 0 && (
                  <div className="mt-3 text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded p-2">
                    <strong>⚠️ Using estimated split:</strong> AvgTPM from the KQL query already includes the {getModelOutputWeight()}× output weight. Input and output are recovered from it with the I/O ratio ({Math.round(formData.inputOutputRatio * 100)}% input / {Math.round((1 - formData.inputOutputRatio) * 100)}% output) to price PAYGO. For a more accurate result, provide separate input/output TPM above or adjust the ratio in Method B.
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-4">
              <div>
                <Label htmlFor="avgPTU">Average PTU (from KQL)</Label>
                <Input
                  id="avgPTU"
                  type="number"
                  value={formData.avgPTU}
                  onChange={(e) => handleInputChange('avgPTU', e.target.value)}
                  placeholder="0"
                />
                <p className="text-sm text-gray-600 mt-1">AvgPTU - average PTU needs</p>
              </div>
              <div>
                <Label htmlFor="p99PTU">P99 PTU (from KQL)</Label>
                <Input
                  id="p99PTU"
                  type="number"
                  value={formData.p99PTU}
                  onChange={(e) => handleInputChange('p99PTU', e.target.value)}
                  placeholder="0"
                />
                <p className="text-sm text-gray-600 mt-1">P99PTU - PTU needs for bursts</p>
              </div>
              <div>
                <Label htmlFor="maxPTU">Max PTU (from KQL)</Label>
                <Input
                  id="maxPTU"
                  type="number"
                  value={formData.maxPTU}
                  onChange={(e) => handleInputChange('maxPTU', e.target.value)}
                  placeholder="0"
                />
                <p className="text-sm text-gray-600 mt-1">MaxPTU - maximum PTU needs</p>
              </div>
              <div>
                <Label htmlFor="recommendedPTU">
                  Recommended PTU (from KQL)
                  <TooltipIcon term="ptu" />
                </Label>
                <Input
                  id="recommendedPTU"
                  type="number"
                  value={formData.recommendedPTU}
                  onChange={(e) => handleInputChange('recommendedPTU', e.target.value)}
                  placeholder="0"
                />
                <p className="text-sm text-gray-600 mt-1">RecommendedPTU - KQL's sizing recommendation</p>
              </div>
              <div>
                <Label htmlFor="monthlyMinutes">Monthly Active Minutes</Label>
                <Input
                  id="monthlyMinutes"
                  type="number"
                  value={formData.monthlyMinutes}
                  onChange={(e) => handleInputChange('monthlyMinutes', e.target.value)}
                  placeholder="43800"
                />
                <p className="text-sm text-gray-600 mt-1">Total minutes of usage per month</p>
              </div>
              <div>
                <Label htmlFor="basePTUs">Base PTUs (for Spillover)</Label>
                <Input
                  id="basePTUs"
                  type="number"
                  value={formData.basePTUs}
                  onChange={(e) => handleInputChange('basePTUs', e.target.value)}
                  placeholder="0"
                />
                <p className="text-sm text-gray-600 mt-1">Base PTU reservation for spillover approach</p>
              </div>
            </div>
            </div>

            {/* Task 4: PTU Validation Warnings */}
            {(() => {
              const validationWarnings = getPTUValidationWarnings();
              return validationWarnings.length > 0 && (
                <div className="mt-4 border border-orange-200 bg-orange-50 rounded-lg px-4 py-3">
                  <div className="flex items-start">
                    <AlertCircle className="h-4 w-4 mt-0.5 text-orange-600 flex-shrink-0" />
                    <div className="ml-1 space-y-2">
                      <strong className="text-orange-800">PTU Input Validation:</strong>
                      {validationWarnings.map((warning, index) => (
                        <div key={index} className="ml-4">
                          <div className="font-medium text-orange-800">{warning.field}:</div>
                          <ul className="ml-4 text-orange-700">
                            {warning.warnings.map((msg, msgIndex) => (
                              <li key={msgIndex} className="text-sm">• {msg}</li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Task 3: PAYG Token-based Pricing Inputs — Method B (Orange) */}
            <Card className="mt-6 border-2 border-orange-300">
              <CardHeader className="bg-orange-50 border-b border-orange-200">
                <CardTitle className="flex items-center gap-2">
                  <DollarSign className="h-5 w-5 text-orange-600" />
                  Method B: PAYG Token Usage (Alternative to TPM)
                </CardTitle>
                <CardDescription>
                  <div className="space-y-2">
                    <div>
                      <strong>💡 Use this section when:</strong>
                    </div>
                    <ul className="text-sm space-y-1 ml-4 list-disc">
                      <li>You don't have Azure Log Analytics data available</li>
                      <li>You know exact input/output token consumption from your app</li>
                      <li>You want precise PAYG cost calculations instead of TPM estimates</li>
                    </ul>
                    <div className="text-sm text-orange-700 bg-orange-100 p-2 rounded mt-3">
                      <strong>How it works:</strong> Enter your monthly token counts below OR use TPM values above. Token counts take priority when both are provided.
                    </div>
                  </div>
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <Label htmlFor="inputTokensMonthly">Monthly Input Tokens</Label>
                    <Input
                      id="inputTokensMonthly"
                      type="number"
                      value={formData.inputTokensMonthly}
                      onChange={(e) => handleInputChange('inputTokensMonthly', e.target.value)}
                      placeholder="0"
                    />
                    <p className="text-sm text-gray-600 mt-1">Total input tokens per month</p>
                  </div>
                  <div>
                    <Label htmlFor="outputTokensMonthly">Monthly Output Tokens</Label>
                    <Input
                      id="outputTokensMonthly"
                      type="number"
                      value={formData.outputTokensMonthly}
                      onChange={(e) => handleInputChange('outputTokensMonthly', e.target.value)}
                      placeholder="0"
                    />
                    <p className="text-sm text-gray-600 mt-1">Total output tokens per month</p>
                  </div>
                  <div>
                    <Label htmlFor="inputOutputRatio" className="flex items-center gap-2">
                      Input/Output Ratio
                      <TooltipIcon term="input-output-ratio" />
                    </Label>
                    <Input
                      id="inputOutputRatio"
                      type="number"
                      step="0.01"
                      min="0"
                      max="1"
                      value={formData.inputOutputRatio}
                      onChange={(e) => handleInputChange('inputOutputRatio', e.target.value)}
                      placeholder="0.5"
                    />
                    <div className="text-sm text-gray-600 mt-1">
                      <div className="mb-2">Ratio of input to total tokens</div>
                      <div className="space-y-1 text-xs">
                        <div><strong>0.5</strong> = 50/50 split (balanced chat)</div>
                        <div><strong>0.7</strong> = 70% input (data analysis)</div>
                        <div><strong>0.3</strong> = 30% input (content generation)</div>
                      </div>
                    </div>
                  </div>
                  <div>
                    <Label htmlFor="cacheRate" className="flex items-center gap-2">
                      Prompt Cache Hit Rate
                      <TooltipIcon term="cache-rate" />
                    </Label>
                    <Input
                      id="cacheRate"
                      type="number"
                      step="0.05"
                      min="0"
                      max="1"
                      value={formData.cacheRate}
                      onChange={(e) => handleInputChange('cacheRate', e.target.value)}
                      placeholder="0"
                    />
                    <div className="text-sm text-gray-600 mt-1">
                      <div className="mb-2">Fraction of input tokens served from cache ({Math.round(formData.cacheRate * 100)}%). Lowers both PTU sizing and PAYGO cost.</div>
                      <div className="space-y-1 text-xs">
                        <div><strong>0</strong> = No caching (default)</div>
                        <div><strong>0.5</strong> = 50% cache hits (typical with system prompts)</div>
                        <div><strong>0.8</strong> = 80% cache hits (heavy prompt reuse)</div>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="mt-4 p-4 border border-blue-200 bg-blue-50 rounded-lg">
                  <div className="flex items-start">
                    <Info className="h-5 w-5 mt-0.5 text-blue-600 flex-shrink-0 mr-2" />
                    <div className="text-blue-800 space-y-3">
                      <div className="font-medium mb-2">🎯 Usage Priority & Input/Output Ratio:</div>
                      <ol className="text-sm space-y-1 list-decimal ml-4">
                        <li><strong>Monthly Token Counts:</strong> If you enter input/output tokens above, these exact values will be used for PAYG calculation</li>
                        <li><strong>TPM + Ratio:</strong> If tokens are blank but you have TPM values, the calculator will estimate tokens using the input/output ratio</li>
                        <li><strong>No Data:</strong> If neither is provided, PAYG cost will be $0</li>
                      </ol>
                      
                      <div className="bg-blue-100 p-3 rounded text-sm">
                        <div className="font-medium mb-2">📊 Understanding Input/Output Ratio:</div>
                        <div className="space-y-2">
                          <div><strong>What it is:</strong> Percentage of input tokens vs total tokens consumed</div>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-2">
                            <div>
                              <div className="font-medium text-blue-700">High Input Ratio (0.7-0.9):</div>
                              <div className="text-xs">• Document analysis</div>
                              <div className="text-xs">• Data classification</div>
                              <div className="text-xs">• Content summarization</div>
                            </div>
                            <div>
                              <div className="font-medium text-purple-700">Low Input Ratio (0.2-0.4):</div>
                              <div className="text-xs">• Content generation</div>
                              <div className="text-xs">• Creative writing</div>
                              <div className="text-xs">• Code generation</div>
                            </div>
                          </div>
                          <div className="text-xs mt-2 text-blue-700">
                            <strong>💰 Why it matters:</strong> Input and output token prices differ by model and deployment. Use the rates shown above.
                          </div>
                        </div>
                      </div>
                      
                      <div className="text-sm bg-blue-100 p-2 rounded">
                        <strong>💡 Pro tip:</strong> Token counts provide the most accurate PAYG estimates, especially for applications with uneven input/output patterns.
                      </div>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Alert className="mt-6 border-green-200 bg-green-50">
              <AlertDescription>
                <div className="space-y-4">
                  <div>
                    <h4 className="text-lg font-semibold text-green-800 mb-2 flex items-center gap-2">
                      Pro Tip: Spillover Strategy
                    </h4>
                    <p className="text-green-700 mb-3">
                      <strong>Spillover Model (Base + PAYGO overflow):</strong> Reserve base PTUs for average usage, let burst traffic "spill over" to PAYGO. 
                      Best for predictable baselines with occasional bursts (≈2–5×).
                    </p>
                  </div>
                  
                  <div className="bg-white p-4 rounded-lg border border-green-200">
                    <h5 className="font-semibold text-green-800 mb-2">📊 Implementation Guide:</h5>
                    <ul className="space-y-2 text-sm text-green-700">
                      <li>• Set base to your AvgPTU or P99PTU from KQL</li>
                      <li>• Overflow traffic is automatically billed at PAYGO rates</li>
                      <li>• Ideal for workloads with predictable baseline + occasional spikes</li>
                    </ul>
                  </div>
                  
                  <div className="bg-blue-50 p-4 rounded-lg border border-blue-200">
                    <h5 className="font-semibold text-blue-800 mb-2">🎯 Example Scenario:</h5>
                    <p className="text-sm text-blue-700">
                      <strong>Need:</strong> 2 PTU average, 8 PTU peaks<br/>
                      <strong>Strategy:</strong> Reserve 2–3 PTUs, let extra 5–6 PTUs use PAYGO<br/>
                      <strong>Benefit:</strong> Cost control + automatic scaling
                    </p>
                  </div>
                </div>
              </AlertDescription>
            </Alert>
          </CardContent>
        </Card>


        {/* Processing choices remain available even when the selected tier cannot be priced. */}
        <Card className="border-amber-200 bg-gradient-to-r from-amber-50 to-orange-50">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Zap className="h-5 w-5 text-amber-600" />
              <CardTitle className="text-amber-900">Processing and latency requirements</CardTitle>
            </div>
            <CardDescription className="text-amber-700">
              Choose the Standard/Priority token mix used in the cost comparison and recommendation.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4 mb-6">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  id="latencyCritical"
                  type="checkbox"
                  checked={optimizationInputs.isLatencyCritical}
                  onChange={(e) => setOptimizationInputs(prev => ({ ...prev, isLatencyCritical: e.target.checked }))}
                />
                <span>Latency-sensitive workload</span>
              </label>
              <p className="text-sm">
                Production does not automatically require Priority. This flag qualifies the recommendation;
                it does not change your selected percentages or guarantee a latency target.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="priorityShare">PAYGO Priority token share: {processingInputs.priorityShare}%</Label>
                  <input
                    id="priorityShare"
                    type="range"
                    min="0"
                    max="100"
                    step="1"
                    className="w-full"
                    value={processingInputs.priorityShare}
                    onChange={(e) => setProcessingInputs(prev => ({ ...prev, priorityShare: Number(e.target.value) }))}
                    aria-describedby="processingAssumption"
                  />
                  <p className="text-sm">{100 - processingInputs.priorityShare}% Standard / {processingInputs.priorityShare}% Priority</p>
                </div>
                <div>
                  <Label htmlFor="spilloverPriorityShare">Spillover Priority token share: {processingInputs.spilloverPriorityShare}%</Label>
                  <input
                    id="spilloverPriorityShare"
                    type="range"
                    min="0"
                    max="100"
                    step="1"
                    className="w-full"
                    value={processingInputs.spilloverPriorityShare}
                    onChange={(e) => setProcessingInputs(prev => ({ ...prev, spilloverPriorityShare: Number(e.target.value) }))}
                    aria-describedby="processingAssumption"
                  />
                  <p className="text-sm">Applies only to overflow beyond the base PTUs, not the PTU traffic.</p>
                </div>
              </div>
              <p id="processingAssumption" className="text-sm">{PROCESSING_ASSUMPTION}</p>
              <p className="text-sm">{SPILLOVER_ASSUMPTION}</p>
              {priorityPricing.available ? (
                <p className="text-sm" data-testid="priority-availability">
                  Priority rates: ${priorityPricing.input}/1M input and ${priorityPricing.output}/1M output.
                  {' '}<a className="underline" href={priorityPricing.sourceUrl} target="_blank" rel="noopener noreferrer">Published pricing</a>
                  {' '}(reviewed {priorityPricing.verifiedAt}; {priorityPricing.context} context).
                  {useCustomPricing && ' Custom pricing applies to Standard only; Priority uses these published rates.'}
                </p>
              ) : (
                <p role="status" data-testid="priority-availability" className="text-sm">
                  Priority unavailable: {priorityPricing.reason}
                  {' '}Keep the shares at 0% for Standard-only estimates, or choose a supported model and location.
                </p>
              )}
              <p className="text-sm">{PRIORITY_CAVEAT}</p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
              <div>
                <h4 className="font-semibold text-amber-900 mb-1">What is it?</h4>
                <p className="text-amber-800">Priority Processing is a pay-per-token option with model-specific latency targets and prices. Estimates here exclude long context and cache writes.</p>
              </div>
              <div>
                <h4 className="font-semibold text-amber-900 mb-1">When to consider?</h4>
                <ul className="text-amber-800 space-y-1">
                  <li>• Latency-sensitive production apps</li>
                  <li>• Need lower latency without a PTU commitment</li>
                  <li>• Variable workloads that need consistent performance</li>
                  <li>• Can combine with PTU (baseline + priority overflow)</li>
                </ul>
              </div>
              <div>
                <h4 className="font-semibold text-amber-900 mb-1">Availability</h4>
                <ul className="text-amber-800 space-y-1">
                  <li>• <strong>Models:</strong> Availability varies by model; verify the official pricing page. GPT-5.6 Luna currently lists Priority Processing as N/A.</li>
                  <li>• <strong>Deployments:</strong> Eligible Global Standard and US Data Zone Standard locations; not Regional or EU Data Zone</li>
                  <li>• <strong>Pricing:</strong> Model-specific rates; not a fixed percentage premium over PAYGO</li>
                </ul>
                <a href="https://learn.microsoft.com/en-us/azure/foundry/openai/concepts/priority-processing"
                   target="_blank" rel="noopener noreferrer"
                   className="inline-block mt-2 text-amber-700 underline font-medium hover:text-amber-900">
                  Learn more →
                </a>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Sticky Executive Summary */}
        {hasValidData && scenarioPricing.available && calculations.calculationKey === calculationKey && calculations.paygoBreakdown && !isCalculating && (
          <div className="sticky top-0 z-10 bg-gradient-to-r from-blue-50/95 to-indigo-50/95 backdrop-blur-sm border border-blue-200 rounded-lg shadow-md p-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-center">
              <div>
                <div className="text-xs text-gray-500 uppercase">Recommendation</div>
                <div className="text-lg font-bold text-blue-600">{calculations.recommendation || 'N/A'}</div>
              </div>
              <div>
                <div className="text-xs text-gray-500 uppercase">
                  {(calculations.monthlySavings || 0) >= 0 ? '1-Year PTU Savings vs Selected PAYGO' : 'Selected PAYGO Advantage vs 1-Year PTU'}
                </div>
                <div className={`text-lg font-bold ${(calculations.monthlySavings || 0) > 0 ? 'text-green-600' : 'text-blue-600'}`}>
                  ${Math.abs(calculations.monthlySavings || 0).toLocaleString(undefined, {maximumFractionDigits: 0})}
                  <span className="text-xs ml-1">{(calculations.monthlySavings || 0) >= 0 ? 'saved' : 'cheaper'}</span>
                </div>
              </div>
              <div>
                <div className="text-xs text-gray-500 uppercase">PTUs Needed</div>
                <div className="text-lg font-bold">{calculations.ptuNeeded || 0}</div>
              </div>
              <div>
                <div className="text-xs text-gray-500 uppercase">Utilization</div>
                <div className="text-lg font-bold">{((calculations.utilizationRate || 0) * 100).toFixed(1)}%</div>
              </div>
            </div>
          </div>
        )}

        {/* Results Section - Only show if user has entered valid data */}
        {!hasValidData ? (
          <Card className="border-gray-300 bg-gradient-to-r from-gray-50 to-blue-50">
            <CardContent className="p-8 text-center">
              <div className="space-y-4">
                <div className="flex items-center justify-center">
                  <BarChart3 className="h-12 w-12 text-gray-400" />
                </div>
                <h3 className="text-xl font-semibold text-gray-700">📊 Ready for Analysis</h3>
                <p className="text-gray-600 max-w-md mx-auto">
                  Enter your KQL query results above to see:
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-md mx-auto text-sm text-gray-600">
                  <div className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-500" />
                    <span>Cost comparisons</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-500" />
                    <span>PTU recommendations</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-500" />
                    <span>Usage pattern analysis</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-500" />
                    <span>Interactive charts</span>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        ) : !scenarioPricing.available ? (
          <Card className="border-amber-300 bg-amber-50">
            <CardContent className="p-8">
              <h3 className="text-xl font-semibold">Cost comparison unavailable</h3>
              <p role="alert">{scenarioPricing.reason} Adjust the selected Priority share or model/location. Missing Standard rates can be supplied through Custom Pricing.</p>
              <p>Savings, recommendations, charts and exports are withheld for this unavailable scenario. No unrelated price is substituted.</p>
              <p className="mt-2"><strong>PTU sizing:</strong> {calculations.calculationKey === calculationKey ? calculations.ptuNeeded : 'Calculating...'} PTUs. Throughput sizing does not require token prices.</p>
            </CardContent>
          </Card>
        ) : isCalculating || calculations.calculationKey !== calculationKey ? (
          <Card className="border-blue-300 bg-gradient-to-r from-blue-50 to-indigo-50">
            <CardContent className="p-8 text-center">
              <div className="space-y-4">
                <div className="flex items-center justify-center">
                  <div className="animate-spin h-12 w-12 border-4 border-blue-500 border-t-transparent rounded-full"></div>
                </div>
                <h3 className="text-xl font-semibold text-blue-700">🔄 Calculating Results</h3>
                <p className="text-blue-600 max-w-md mx-auto">
                  Analyzing your usage patterns and calculating optimal PTU recommendations...
                </p>
              </div>
            </CardContent>
          </Card>
        ) : !calculations.paygoBreakdown ? (
          <Alert variant="destructive"><AlertDescription>{calculations.exportError || 'Calculation unavailable. Please check the workload inputs.'}</AlertDescription></Alert>
        ) : (
          <div className="space-y-6">{/* Results content starts here */}
            
            <Tabs defaultValue="costs" className="w-full">
              <TabsList className="grid w-full grid-cols-4">
                <TabsTrigger value="costs"><DollarSign className="h-4 w-4 mr-1 inline" /> Cost Analysis</TabsTrigger>
                <TabsTrigger value="patterns"><BarChart3 className="h-4 w-4 mr-1 inline" /> Usage Patterns</TabsTrigger>
                <TabsTrigger value="optimization"><Shield className="h-4 w-4 mr-1 inline" /> Optimization</TabsTrigger>
                <TabsTrigger value="advanced"><Settings className="h-4 w-4 mr-1 inline" /> Advanced</TabsTrigger>
              </TabsList>
              
              <TabsContent value="costs" className="space-y-6">

            {/* Enhanced Results Component (Enhancement #4) */}
            {enableEnhancedResults && (
              <EnhancedResults
                results={calculations}
                onExport={handleExportCSV}
              />
            )}
            
            {/* Cost Comparison Cards */}
            <div className={`cost-cards-section grid grid-cols-1 md:grid-cols-2 ${calculations.isPrioritySupported ? 'lg:grid-cols-5' : 'lg:grid-cols-4'} gap-4`}>
              <Card className="bg-gray-50 border-gray-200">
                <CardContent className="p-4 text-center">
                  <h3 className="font-medium text-gray-800">{getPaygoLabel(processingInputs.priorityShare)}</h3>
                  <p className="text-xs text-gray-600 mb-2">Selected mix; effective blended rates below</p>
                  {/* Task 3: Enhanced PAYGO breakdown */}
                  {calculations.paygoBreakdown && (
                    <div className="text-xs text-gray-600 mb-2 space-y-1">
                      <div>Input: ${calculations.paygoBreakdown.inputCost?.toFixed(2) || '0.00'}</div>
                      <div>Output: ${calculations.paygoBreakdown.outputCost?.toFixed(2) || '0.00'}</div>
                      {calculations.paygoBreakdown.pricing && (
                        <div className="mt-1 pt-1 border-t border-gray-300">
                          <div>${calculations.paygoBreakdown.pricing.input}/M input</div>
                          <div>${calculations.paygoBreakdown.pricing.output}/M output</div>
                        </div>
                      )}
                    </div>
                  )}
                  <div className="text-right">
                    <span className="text-xs text-gray-600">Pay-as-you-go</span>
                    <div data-testid="selected-paygo-cost" className="text-2xl font-bold text-gray-600">${calculations.monthlyPaygoCost.toFixed(2)}</div>
                    {calculations.monthlyStandardCost != null && processingInputs.priorityShare > 0 && (
                      <p className="text-xs">Standard-only baseline: ${calculations.monthlyStandardCost.toFixed(2)}</p>
                    )}
                  </div>
                </CardContent>
              </Card>

              {calculations.isPrioritySupported && (
                <Card className="bg-amber-50 border-amber-300">
                  <CardContent className="p-4 text-center">
                    <div className="flex items-center justify-between mb-1">
                      <h3 className="font-medium text-amber-800">Priority (100%)</h3>
                      <Badge variant="secondary" className="bg-amber-100 text-amber-800 text-[10px]">
                        Reference
                      </Badge>
                    </div>
                    <p className="text-xs text-amber-700 mb-2">All tokens at Priority rates; eligibility conditions apply</p>
                    {calculations.priorityBreakdown && (
                      <div className="text-xs text-amber-700 mb-2 space-y-1">
                        <div>Input: ${calculations.priorityBreakdown.inputCost?.toFixed(2) || '0.00'}</div>
                        <div>Output: ${calculations.priorityBreakdown.outputCost?.toFixed(2) || '0.00'}</div>
                        <div className="mt-1 pt-1 border-t border-amber-300">
                          <div>${calculations.priorityBreakdown.pricing.input}/M input</div>
                          <div>${calculations.priorityBreakdown.pricing.output}/M output</div>
                        </div>
                      </div>
                    )}
                    <div className="text-right">
                      {calculations.monthlyStandardCost > 0 && (
                        <span className="text-xs text-amber-700">{Math.round(((calculations.monthlyPriorityCost / calculations.monthlyStandardCost) - 1) * 100)}% vs Standard-only baseline</span>
                      )}
                      <div className="text-2xl font-bold text-amber-700">${calculations.monthlyPriorityCost?.toFixed(2) || '0.00'}</div>
                    </div>
                  </CardContent>
                </Card>
              )}

              <Card className="bg-blue-50 border-blue-200">
                <CardContent className="p-4 text-center">
                  <h3 className="font-medium text-blue-800">PTU (On-Demand)</h3>
                  <p className="text-xs text-blue-600 mb-2">
                    {calculations.ptuNeeded || 0} PTUs needed
                    {calculations.isUsingMinimum && (
                      <span className="block text-xs text-orange-600 mt-1">
                        (Minimum: {calculations.enhancedPTUData?.minPTU || 0} PTUs, Increment: {calculations.enhancedPTUData?.increment || 1})
                      </span>
                    )}
                  </p>
                  <div className="text-right">
                    <span className="text-xs text-blue-600">On-demand hourly</span>
                    <div className="text-2xl font-bold text-blue-600">${calculations.monthlyPtuCost?.toFixed(2) || '0.00'}</div>
                  </div>
                </CardContent>
              </Card>

              <Card className="bg-green-50 border-green-300">
                <CardContent className="p-4 text-center">
                  <div className="flex items-center justify-between mb-1">
                    <h3 className="font-medium text-green-800">PTU (Monthly)</h3>
                    <Badge variant="secondary" className="bg-green-100 text-green-800">
                      {calculations.monthlyReservationDiscount ?? 64}% off
                    </Badge>
                  </div>
                  <p className="text-xs text-green-600 mb-2">
                    Save ${calculations.monthlySavingsVsOnDemand?.toFixed(2) || '0.00'}/mo
                    <span className="block text-xs text-green-700">vs on-demand hourly</span>
                  </p>
                  <div className="text-right">
                    <span className="text-xs text-green-600">
                      1-month reservation
                    </span>
                    <div className="text-2xl font-bold text-green-600">${calculations.monthlyPtuReservationCost?.toFixed(2) || '0.00'}</div>
                  </div>
                </CardContent>
              </Card>

              <Card className="bg-green-100 border-green-300">
                <CardContent className="p-4 text-center">
                  <div className="flex items-center justify-between mb-1">
                    <h3 className="font-medium text-green-800">PTU (1-Year)</h3>
                    <Badge variant="secondary" className="bg-green-200 text-green-900">
                      {calculations.yearlyReservationDiscount ?? 70}% off
                    </Badge>
                  </div>
                  <p className="text-xs text-green-700 mb-2">
                    Save ${calculations.oneYearSavings?.toFixed(2) || '0.00'}/mo
                    <span className="block text-xs text-green-600">vs on-demand hourly</span>
                  </p>
                  <div className="text-right">
                    <span className="text-xs text-green-700">1-year commitment</span>
                    <div className="text-2xl font-bold text-green-800">${calculations.yearlyReservationMonthly?.toFixed(2) || '0.00'}</div>
                  </div>
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader>
                <CardTitle>Selected spillover scenario</CardTitle>
                <CardDescription>{processingInputs.spilloverPriorityShare}% of overflow tokens use Priority</CardDescription>
              </CardHeader>
              <CardContent>
                {calculations.hybridTotalCost == null ? (
                  <p role="alert">Spillover cost unavailable: {calculations.spilloverUnavailableReason} Adjust its Priority share or the selected model/location. This option is excluded from the recommendation and charts.</p>
                ) : (
                  <div className="space-y-2">
                    <p>Base: {calculations.hybridBasePTU} PTUs at monthly reservation rates = ${calculations.hybridBaseCost.toFixed(2)}/month.</p>
                    <p>Overflow: ${calculations.hybridOverflowCost.toFixed(2)}/month.</p>
                    <p data-testid="spillover-cost">Total: ${calculations.hybridTotalCost.toFixed(2)}/month.</p>
                    <p>With a 1-year base reservation: ${calculations.hybridYearlyTotalCost.toFixed(2)}/month equivalent, including the same overflow.</p>
                  </div>
                )}
                <p className="text-sm mt-2">{SPILLOVER_ASSUMPTION}</p>
              </CardContent>
            </Card>

            {/* Cost Comparison Chart */}
            <Card>
              <CardHeader>
                <CardTitle>Cost Comparison Chart</CardTitle>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart data={calculations.chartData || []}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="name" />
                    <YAxis />
                    <Tooltip formatter={(value) => [`$${value.toFixed(2)}`, 'Monthly Cost']} />
                    <Legend />
                    <Bar dataKey="cost" fill="#8884d8" />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            {/* Recommendation */}
            <Card className="recommendation-section">
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Target className="h-5 w-5 text-blue-600" />
                  <CardTitle>Recommendation</CardTitle>
                </div>
                <CardDescription>Selected processing mix, reservation terms and latency qualification</CardDescription>
              </CardHeader>
              <CardContent>
                <Card className="bg-yellow-50 border-yellow-200 mb-4">
                  <CardContent className="p-4">
                    <div className="flex items-center gap-2 mb-2">
                      {calculations.recommendationDetails.requiresReview
                        ? <AlertTriangle className="h-8 w-8 text-amber-500" />
                        : <CheckCircle className="h-8 w-8 text-green-600" />}
                      <h3 data-testid="recommendation" className="font-medium text-yellow-800">Recommended: {calculations.recommendation}</h3>
                    </div>
                    <p className="text-yellow-700 mb-4">{calculations.recommendationReason || 'Enter TPM values to see recommendations'}</p>
                    <p className="text-sm mb-4">Lowest modeled cost: {calculations.recommendationDetails.costLeader}. Cost ranking does not certify latency compliance.</p>
                    
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <h4 className="font-medium text-green-800 mb-2 flex items-center gap-2">
                          <CheckCircle className="h-4 w-4" />
                          Next Steps
                        </h4>
                        <ol className="list-decimal list-inside space-y-1 text-sm text-green-700">
                          {calculations.recommendationDetails.nextSteps.map(step => <li key={step}>{step}</li>)}
                        </ol>
                      </div>
                      
                      <div>
                        <h4 className="font-medium text-orange-800 mb-2 flex items-center gap-2">
                          <AlertCircle className="h-4 w-4" />
                          Considerations
                        </h4>
                        <ul className="list-disc list-inside space-y-1 text-sm text-orange-700">
                          {calculations.recommendationDetails.considerations.map(item => <li key={item}>{item}</li>)}
                        </ul>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <div className="flex items-center gap-2">
                      <BarChart3 className="h-5 w-5 text-blue-600" />
                      <CardTitle>Analysis Summary</CardTitle>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                      <div className="text-center">
                        <div className="text-sm text-gray-600">Current TPM</div>
                        <div className="text-2xl font-bold text-blue-600">{formData.avgTPM.toLocaleString()}</div>
                      </div>
                      <div className="text-center">
                        <div className="text-sm text-gray-600">Recommended Cost</div>
                        <div className="text-2xl font-bold text-green-600">
                          {calculations.recommendationDetails.monthlyCost == null
                            ? 'Pending latency review'
                            : `$${calculations.recommendationDetails.monthlyCost.toFixed(2)}`}
                        </div>
                      </div>
                      <div className="text-center">
                        <div className="text-sm text-gray-600">PTU Utilization</div>
                        <div className="text-2xl font-bold text-orange-600">{((calculations.utilizationRate || 0) * 100).toFixed(1)}%</div>
                      </div>
                      <div className="text-center">
                        <div className="text-sm text-gray-600">
                          {(calculations.monthlySavings || 0) >= 0 ? '1-Year PTU Savings vs Selected PAYGO' : 'Selected PAYGO Advantage vs 1-Year PTU'}
                        </div>
                        <div className={`text-2xl font-bold ${(calculations.monthlySavings || 0) >= 0 ? 'text-purple-600' : 'text-blue-600'}`}>
                          ${Math.abs(calculations.monthlySavings || 0).toFixed(2)}
                          <span className="text-xs ml-1">{(calculations.monthlySavings || 0) >= 0 ? '/mo' : 'cheaper'}</span>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </CardContent>
            </Card>

            {/* Task 10: Export Functionality */}
            <Card className="bg-gradient-to-r from-blue-50 to-green-50 border-blue-200 export-section">
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Download className="h-5 w-5 text-blue-600" />
                  <CardTitle className="text-blue-800">Export Analysis Report</CardTitle>
                </div>
                <CardDescription>Download comprehensive cost analysis and recommendations</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-3">
                    <h4 className="font-medium text-gray-800">Report Contents:</h4>
                    <div className="space-y-2 text-sm text-gray-600">
                      <div className="flex items-center gap-2">
                        <CheckCircle className="h-4 w-4 text-green-500" />
                        Configuration summary ({selectedModel}, {selectedRegion}, {selectedDeployment})
                      </div>
                      <div className="flex items-center gap-2">
                        <CheckCircle className="h-4 w-4 text-green-500" />
                        Cost breakdown (PTU vs PAYG)
                      </div>
                      <div className="flex items-center gap-2">
                        <CheckCircle className="h-4 w-4 text-green-500" />
                        Reservation savings opportunities
                      </div>
                      <div className="flex items-center gap-2">
                        <CheckCircle className="h-4 w-4 text-green-500" />
                        Usage pattern analysis
                      </div>
                      <div className="flex items-center gap-2">
                        <CheckCircle className="h-4 w-4 text-green-500" />
                        Personalized recommendations
                      </div>
                    </div>
                  </div>
                  <div className="space-y-3">
                    <h4 className="font-medium text-gray-800 mb-2">Export Options:</h4>
                    <div className="space-y-2">
                      <Button 
                        onClick={handleExportCSV}
                        className="w-full bg-blue-600 hover:bg-blue-700 text-white"
                        variant="default"
                      >
                        <Download className="h-4 w-4 mr-2" />
                        Export as CSV
                      </Button>
                      <Button 
                        onClick={handleExportJSON}
                        className="w-full bg-green-600 hover:bg-green-700 text-white"
                        variant="default"
                      >
                        <Download className="h-4 w-4 mr-2" />
                        Export as JSON
                      </Button>
                    </div>
                    <p className="text-xs text-gray-500 mt-2">
                      Files include timestamp and are ready for sharing or further analysis
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>

              </TabsContent>

              <TabsContent value="patterns" className="space-y-6">

            {/* Burst Pattern Analysis */}
            <Card className="results-section">
              <CardHeader>
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-5 w-5 text-blue-600" />
                  <CardTitle>Burst Pattern Analysis</CardTitle>
                </div>
                <CardDescription>Understanding your usage patterns for optimal PTU sizing</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <Card className="bg-blue-50 border-blue-200">
                    <CardContent className="p-4 text-center">
                      <h3 className="font-medium text-blue-800">Usage Pattern</h3>
                      <div className="text-2xl font-bold text-blue-600 mt-2">{calculations.usagePattern || 'N/A'}</div>
                      <p className="text-sm text-blue-600 mt-1">
                        {calculations.usagePattern === 'Steady' && 'Consistent usage with minimal spikes'}
                        {calculations.usagePattern === 'Bursty' && 'Moderate spikes in usage patterns'}
                        {calculations.usagePattern === 'Spiky' && 'High variability with significant peaks'}
                        {!calculations.usagePattern && 'Enter TPM values to see usage pattern analysis'}
                      </p>
                    </CardContent>
                  </Card>

                  <Card className="bg-green-50 border-green-200">
                    <CardContent className="p-4 text-center">
                      <h3 className="font-medium text-green-800">Burst Ratio</h3>
                      <div className="text-2xl font-bold text-green-600 mt-2">{calculations.burstRatio?.toFixed(1) || '0.0'}x</div>
                      <p className="text-sm text-green-600 mt-1">P99 vs Average TPM</p>
                    </CardContent>
                  </Card>

                  <Card className="bg-purple-50 border-purple-200">
                    <CardContent className="p-4 text-center">
                      <h3 className="font-medium text-purple-800">Peak Ratio</h3>
                      <div className="text-2xl font-bold text-purple-600 mt-2">{calculations.peakRatio?.toFixed(1) || '0.0'}x</div>
                      <p className="text-sm text-purple-600 mt-1">Max vs Average TPM</p>
                    </CardContent>
                  </Card>
                </div>
              </CardContent>
            </Card>

            {/* Reservation Savings Opportunity */}
            <Card className="bg-green-50 border-green-200">
              <CardHeader>
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-5 w-5 text-green-600" />
                  <CardTitle className="text-green-800">Reservation Savings Opportunity</CardTitle>
                </div>
                <CardDescription className="text-green-700">Potential savings with PTU reservations vs on-demand hourly pricing</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <Card className="bg-green-100 border-green-300">
                    <CardContent className="p-4 text-center">
                      <div className="flex items-center justify-between mb-1">
                        <h3 className="font-medium text-green-800">Monthly Reservation</h3>
                        <Badge variant="secondary" className="bg-green-100 text-green-800">{calculations.monthlyReservationDiscount ?? 64}% off</Badge>
                      </div>
                      <p className="text-xs text-green-600 mb-2">Save ${calculations.monthlySavingsVsOnDemand?.toFixed(2) || '0.00'}/mo</p>
                      <div className="text-right">
                        <span className="text-xs text-green-600">No long-term commitment</span>
                        <div className="text-2xl font-bold text-green-600">${calculations.monthlyPtuReservationCost?.toFixed(2) || '0.00'}/mo</div>
                      </div>
                    </CardContent>
                  </Card>

                  <Card className="bg-green-100 border-green-300">
                    <CardContent className="p-4 text-center">
                      <div className="flex items-center justify-between mb-1">
                        <h3 className="font-medium text-green-800">1-Year Reservation</h3>
                        <Badge variant="secondary" className="bg-green-200 text-green-900">{calculations.yearlyReservationDiscount ?? 70}% off</Badge>
                      </div>
                      <p className="text-xs text-green-700 mb-2">Save ${calculations.oneYearSavings?.toFixed(2) || '0.00'}/mo</p>
                      <div className="text-right">
                        <span className="text-xs text-green-700">{calculations.oneYearSavingsPercent?.toFixed(0) || '0'}% savings vs on-demand</span>
                        <div className="text-2xl font-bold text-green-800">${calculations.yearlyReservationMonthly?.toFixed(2) || '0.00'}/mo</div>
                      </div>
                    </CardContent>
                  </Card>
                </div>

                <Card className="mt-4 bg-gradient-to-r from-green-100 to-blue-100 border-green-300">
                  <CardContent className="p-4 text-center">
                    <h3 className="font-medium text-green-800 mb-2">1-Year Total Savings vs On-Demand</h3>
                    <div className="text-3xl font-bold text-green-600">${((calculations.oneYearSavings || 0) * 12).toFixed(2)}</div>
                    <p className="text-sm text-green-700 mt-1">Over full term</p>
                  </CardContent>
                </Card>
              </CardContent>
            </Card>

            {/* Usage Metrics and Cost Efficiency */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-6">
              <Card>
                <CardHeader>
                  <div className="flex items-center gap-2">
                    <BarChart3 className="h-5 w-5 text-blue-600" />
                    <CardTitle>Usage Metrics</CardTitle>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2">
                    <div className="flex justify-between">
                      <span>Average TPM:</span>
                      <span className="font-semibold">{formData.avgTPM.toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Calculated PTUs:</span>
                      <span className="font-semibold">{calculations.calculatedPTU || 0}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>PTUs Needed:</span>
                      <span className="font-semibold">{calculations.ptuNeeded || 0}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Monthly Tokens:</span>
                      <span className="font-semibold">{calculations.monthlyTokens?.toFixed(1) || '0.0'}M</span>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <div className="flex items-center gap-2">
                    <CheckCircle className="h-5 w-5 text-green-600" />
                    <CardTitle>Cost Efficiency</CardTitle>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2">
                    <div className="flex justify-between">
                      <span>Cost per 1M tokens:</span>
                      <span className="font-semibold">${calculations.costPer1MTokens?.toFixed(2) || '0.00'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Utilization:</span>
                      <span className="font-semibold">{((calculations.utilizationRate || 0) * 100).toFixed(1)}%</span>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>

              </TabsContent>

              <TabsContent value="optimization" className="optimization-section space-y-6">

            {/* Optimization Settings Panel */}
            <Card className="border-blue-200 bg-blue-50/50">
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Shield className="h-5 w-5 text-blue-600" />
                  <CardTitle className="text-blue-800">Workload Configuration</CardTitle>
                </div>
                <CardDescription>Configure your request shape and workload characteristics for accurate throttling analysis.</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div className="space-y-2">
                    <Label className="text-sm font-medium">max_tokens setting</Label>
                    <Input
                      type="number"
                      min={1}
                      max={128000}
                      value={optimizationInputs.maxTokens}
                      onChange={(e) => setOptimizationInputs(prev => ({ ...prev, maxTokens: Math.max(1, Number(e.target.value) || 4096) }))}
                      className="w-full"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-sm font-medium">Actual avg output tokens</Label>
                    <Input
                      type="number"
                      min={1}
                      max={128000}
                      value={optimizationInputs.actualOutputTokens}
                      onChange={(e) => setOptimizationInputs(prev => ({ ...prev, actualOutputTokens: Math.max(1, Number(e.target.value) || 200) }))}
                      className="w-full"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-sm font-medium">Avg prompt tokens</Label>
                    <Input
                      type="number"
                      min={1}
                      max={128000}
                      value={optimizationInputs.promptTokens}
                      onChange={(e) => setOptimizationInputs(prev => ({ ...prev, promptTokens: Math.max(1, Number(e.target.value) || 500) }))}
                      className="w-full"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap gap-6 mt-4 pt-4 border-t border-blue-200">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={optimizationInputs.hasRetryLogic}
                      onChange={(e) => setOptimizationInputs(prev => ({ ...prev, hasRetryLogic: e.target.checked }))}
                      className="rounded border-gray-300"
                    />
                    <span className="text-sm">Has retry logic</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={optimizationInputs.isStreamingWorkload}
                      onChange={(e) => setOptimizationInputs(prev => ({ ...prev, isStreamingWorkload: e.target.checked }))}
                      className="rounded border-gray-300"
                    />
                    <span className="text-sm">Streaming workload</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={optimizationInputs.isLatencyCritical}
                      onChange={(e) => setOptimizationInputs(prev => ({ ...prev, isLatencyCritical: e.target.checked }))}
                      className="rounded border-gray-300"
                    />
                    <span className="text-sm">Latency critical</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={optimizationInputs.hasAPIM}
                      onChange={(e) => setOptimizationInputs(prev => ({ ...prev, hasAPIM: e.target.checked }))}
                      className="rounded border-gray-300"
                    />
                    <span className="text-sm">Has APIM Gateway</span>
                  </label>
                </div>
              </CardContent>
            </Card>

            {/* 429 Risk Score & Throttling Advisor */}
            <ThrottlingAdvisor
              ptuCount={calculations.ptuNeeded || undefined}
              tokensPerPTU={getCurrentModelThroughput()}
              avgTPM={calculations.normalizedAvgTPM || 0}
              p99TPM={calculations.normalizedP99TPM || 0}
              maxTokens={optimizationInputs.maxTokens}
              actualOutputTokens={optimizationInputs.actualOutputTokens}
              promptTokens={optimizationInputs.promptTokens}
              burstRatio={calculations.burstRatio || undefined}
              hasRetryLogic={optimizationInputs.hasRetryLogic}
              hasSpillover={formData.basePTUs > 0}
              priorityAvailable={priorityPricing.available}
              usagePattern={calculations.usagePattern || 'Steady'}
            />

            {/* max_tokens & Concurrency Estimator */}
            <MaxTokensOptimizer
              ptuCount={calculations.ptuNeeded || 50}
              selectedModel={selectedModel}
              throughputPerPTU={getCurrentModelThroughput()}
            />

            {/* Leaky Bucket Utilization Visualization */}
            <LeakyBucketVisualization
              ptuCount={calculations.ptuNeeded || 50}
              tokensPerPTU={getCurrentModelThroughput()}
              selectedModel={selectedModel}
            />

            {/* Spillover Architecture Comparison */}
            <SpilloverComparison
              burstRatio={calculations.burstRatio || 1.0}
              isStreamingWorkload={optimizationInputs.isStreamingWorkload}
              hasAPIM={optimizationInputs.hasAPIM}
              isLatencyCritical={optimizationInputs.isLatencyCritical}
              priorityAvailable={priorityPricing.available}
              priorityUnavailableReason={priorityPricing.reason}
            />

            {/* Retry Logic Calculator */}
            <RetryCalculator />

            {/* Right-Size My Deployment Wizard */}
            <RightSizeWizard
              selectedModel={selectedModel}
              selectedDeployment={selectedDeployment}
              ptuHourlyRate={currentPricing?.ptu_hourly || 2.0}
              onApply={({ ptuCount, basePTUs }) => {
                if (ptuCount) {
                  setFormData(prev => ({
                    ...prev,
                    recommendedPTU: ptuCount,
                    basePTUs: basePTUs || 0
                  }));
                }
              }}
            />

              </TabsContent>

              <TabsContent value="advanced" className="space-y-6">

            {/* Pricing Data Status */}
            <Card className="bg-gradient-to-r from-purple-50 to-blue-50 border-purple-200">
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Globe className="h-5 w-5 text-purple-600" />
                  <CardTitle className="text-purple-800">Pricing Data Status</CardTitle>
                </div>
                <CardDescription>How pricing data is sourced for your calculations</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="space-y-1">
                      <span className="text-sm text-gray-600">Active Source</span>
                      <div className="text-sm font-medium">
                        {currentPricing?.pricingSource === 'azure-api-live' ? (
                          <span className="text-green-700">✅ Azure Retail Prices API</span>
                        ) : currentPricing?.pricingSource === 'service-fallback' ? (
                          <span className="text-yellow-700">⚠️ Service Fallback</span>
                        ) : (
                          <span className="text-blue-700">📦 Official Hardcoded Rates</span>
                        )}
                      </div>
                    </div>
                    <div className="space-y-1">
                      <span className="text-sm text-gray-600">Last Fetched</span>
                      <div className="text-sm font-medium">
                        {currentPricing?.livePricingTimestamp 
                          ? new Date(currentPricing.livePricingTimestamp).toLocaleString()
                          : 'Using bundled data'}
                      </div>
                    </div>
                    <div className="space-y-1">
                      <span className="text-sm text-gray-600">Cache</span>
                      <div className="text-sm font-medium">3-hour TTL (auto-refresh)</div>
                    </div>
                  </div>
                  
                  <div className="space-y-2 p-3 bg-gray-50 rounded-lg border">
                    <div className="flex items-center gap-2">
                      <Info className="h-4 w-4 text-blue-600" />
                      <span className="text-sm font-medium text-gray-700">Pricing Priority</span>
                    </div>
                    <div className="text-xs text-gray-600 space-y-1">
                      <div>1. <strong>Custom Override</strong> — your own rates (if configured)</div>
                      <div>2. <strong>Live Azure API</strong> — real-time from <a href="https://learn.microsoft.com/en-us/rest/api/cost-management/retail-prices/azure-retail-prices" target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">Azure Retail Prices API</a></div>
                      <div>3. <strong>Official Hardcoded</strong> — curated from Microsoft documentation</div>
                      <div>4. <strong>Fallback</strong> — conservative estimates</div>
                    </div>
                  </div>
                  
                  <div className="flex justify-center">
                    <Button 
                      onClick={() => refreshPricingData()}
                      disabled={isLoadingExternalPricing}
                      className="min-w-[200px]"
                      variant="outline"
                    >
                      {isLoadingExternalPricing ? (
                        <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                      ) : (
                        <RefreshCw className="h-4 w-4 mr-2" />
                      )}
                      {isLoadingExternalPricing ? 'Refreshing...' : 'Refresh Live Pricing'}
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* PTU Cost-Effectiveness Guidelines */}
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Info className="h-5 w-5 text-blue-600" />
                  <CardTitle>PTU Cost-Effectiveness Guidelines</CardTitle>
                </div>
                <CardDescription>Understand when to use PAYGO, Hybrid, or full PTU reservations based on your usage patterns</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <Card className="border-red-200 bg-red-50">
                    <CardContent className="p-4">
                      <div className="flex items-center gap-2 mb-2">
                        <XCircle className="h-6 w-6 text-red-400" />
                        <h3 className="font-medium text-red-800">Stay on PAYGO</h3>
                      </div>
                      <div className="space-y-2 text-sm">
                        <div><strong>TPM Range:</strong> &lt;10,000 TPM</div>
                        <div><strong>PTU Utilization:</strong> &lt;20% capacity</div>
                        <div><strong>Why PAYGO:</strong> Only pay for actual usage</div>
                        <div><strong>Cost Impact:</strong> Avoid paying for unused capacity</div>
                      </div>
                    </CardContent>
                  </Card>

                  <Card className="border-yellow-200 bg-yellow-50">
                    <CardContent className="p-4">
                      <div className="flex items-center gap-2 mb-2">
                        <AlertTriangle className="h-6 w-6 text-amber-500" />
                        <h3 className="font-medium text-yellow-800">Consider Spillover Model</h3>
                      </div>
                      <div className="space-y-2 text-sm">
                        <div><strong>TPM Range:</strong> 10,000-30,000 TPM</div>
                        <div><strong>Strategy:</strong> Base PTUs + PAYGO overflow</div>
                        <div><strong>Best For:</strong> Variable workloads with peaks</div>
                        <div><strong>Benefits:</strong> Cost control + scalability</div>
                      </div>
                    </CardContent>
                  </Card>

                  <Card className="border-green-200 bg-green-50">
                    <CardContent className="p-4">
                      <div className="flex items-center gap-2 mb-2">
                        <CheckCircle className="h-6 w-6 text-green-600" />
                        <h3 className="font-medium text-green-800">Full PTU Reservation</h3>
                      </div>
                      <div className="space-y-2 text-sm">
                        <div><strong>TPM Range:</strong> &gt;30,000 TPM sustained</div>
                        <div><strong>PTU Utilization:</strong> &gt;60% capacity</div>
                        <div><strong>Potential Savings:</strong> 15-40% vs PAYGO</div>
                        <div><strong>Best For:</strong> Predictable, high-volume usage</div>
                      </div>
                    </CardContent>
                  </Card>
                </div>

                <Card className="mt-4">
                  <CardHeader>
                    <div className="flex items-center gap-2">
                      <BarChart3 className="h-5 w-5 text-blue-600" />
                      <CardTitle>Key Decision Factors</CardTitle>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <ul className="space-y-2 text-sm">
                      <li><strong>• Usage Consistency:</strong> PTUs work best for predictable, sustained workloads</li>
                      <li><strong>• Capacity Planning:</strong> Each PTU provides guaranteed throughput capacity (varies by model)</li>
                      <li><strong>• Break-Even Point:</strong> Compare the selected Standard/Priority mix with the chosen PTU reservation term; there is no universal utilization threshold.</li>
                      <li><strong>• Latency Requirements:</strong> Priority has model-specific targets and eligibility conditions. Validate latency and fallback behavior; a cost recommendation does not certify an SLA.</li>
                      <li><strong>• Growth Projections:</strong> Consider future usage patterns, not just current needs</li>
                    </ul>
                  </CardContent>
                </Card>
              </CardContent>
            </Card>

            {/* Interactive Analytics Dashboard with dynamic data - Updated */}
            {showInteractiveCharts && (
              <div className="interactive-charts-section">
                <InteractiveCharts
                costData={{
                  paygo: calculations.monthlyPaygoCost || 0,
                  ptuHourly: calculations.monthlyPtuHourlyCost || 0,
                  ptuMonthly: calculations.monthlyPtuReservationCost || 0,
                  ptuYearly: calculations.yearlyReservationMonthly || 0,
                  savings: calculations.monthlySavings || 0,
                  priority: calculations.isPrioritySupported ? calculations.monthlyPriorityCost : null,
                  paygoLabel: getPaygoLabel(processingInputs.priorityShare),
                  standard: calculations.monthlyStandardCost,
                  spillover: calculations.hybridTotalCost,
                  spilloverLabel: `Spillover monthly (${processingInputs.spilloverPriorityShare}% Priority)`,
                  spilloverYearly: calculations.hybridYearlyTotalCost,
                  spilloverYearlyLabel: `Spillover 1-year (${processingInputs.spilloverPriorityShare}% Priority)`
                }}
                utilizationData={{
                  utilization: calculations.utilizationRate || 0,
                  burstRatio: calculations.burstRatio || 1.0,
                  peakRatio: calculations.peakRatio || 1.0
                }}
                projectionData={{
                  monthly: calculations.monthlyPaygoCost || 0,
                  yearly: (calculations.monthlyPaygoCost * 12) || 0
                }}
                burstData={{
                  pattern: calculations.usagePattern || 'Steady',
                  efficiency: calculations.utilizationRate || 0
                }}
                calculations={calculations}
                selectedModel={selectedModel}
                selectedRegion={selectedRegion}
              />
              </div>
            )}

            {/* Official Pricing Transparency */}
            {hasValidData && currentPricing?.officialPricing && (
              <Card className="border-indigo-200 bg-indigo-50 mb-6">
                <CardHeader>
                  <div className="flex items-center gap-2">
                    <DollarSign className="h-5 w-5 text-indigo-600" />
                    <CardTitle className="text-indigo-800">Official PTU Pricing Transparency</CardTitle>
                  </div>
                  <CardDescription className="text-indigo-700">
                    Aligned with Microsoft's official PTU pricing with accurate deployment multipliers and reservation discounts
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    <div className="space-y-3">
                      <h4 className="font-medium text-indigo-800 flex items-center gap-2">
                        <Target className="h-4 w-4" />
                        Base Rate Structure
                      </h4>
                      <div className="space-y-2 text-sm">
                        <div><strong>On-Demand Hourly:</strong> US${currentPricing.ptu_hourly}/PTU-hour</div>
                        <div><strong>On-Demand Monthly:</strong> ${(currentPricing.ptu_hourly * 730).toFixed(0)}/PTU (730 hrs)</div>
                        <div><strong>Your Region:</strong> {selectedRegion.toUpperCase()}</div>
                        <div><strong>Deployment:</strong> {selectedDeployment} ({currentPricing.officialPricing?.multipliers?.deployment || 1}x multiplier)</div>
                      </div>
                    </div>
                    <div className="space-y-3">
                      <h4 className="font-medium text-indigo-800 flex items-center gap-2">
                        <Clock className="h-4 w-4" />
                        Reservation Discounts
                      </h4>
                      <div className="space-y-2 text-sm">
                        <div>
                          <strong>Monthly Reservation:</strong> {currentPricing.officialPricing?.discount?.monthlyVsHourly || 64}% off on-demand
                          <div className="text-xs text-indigo-600">${currentPricing.ptu_monthly}/PTU/month</div>
                        </div>
                        <div>
                          <strong>1-Year Reservation:</strong> {currentPricing.officialPricing?.discount?.yearlyVsHourly || 70}% off on-demand
                          <div className="text-xs text-indigo-600">${currentPricing.ptu_yearly}/PTU/year (${(currentPricing.ptu_yearly / 12).toFixed(0)}/mo)</div>
                        </div>
                        <div className="pt-2 border-t border-indigo-200"><strong>1-Year vs Monthly:</strong> {currentPricing.officialPricing?.discount?.yearlyVsMonthly || 15}% additional savings</div>
                      </div>
                    </div>
                    <div className="space-y-3">
                      <h4 className="font-medium text-indigo-800 flex items-center gap-2">
                        <Zap className="h-4 w-4" />
                        Your Calculations ({calculations.ptuNeeded || 0} PTUs)
                      </h4>
                      <div className="space-y-2 text-sm">
                        <div><strong>On-Demand:</strong> ${(calculations.ptuNeeded * currentPricing.ptu_hourly * 730).toLocaleString()}/mo</div>
                        <div><strong>Monthly Reserved:</strong> ${(calculations.ptuNeeded * currentPricing.ptu_monthly).toLocaleString()}/mo</div>
                        <div><strong>1-Year Reserved:</strong> ${((calculations.ptuNeeded * currentPricing.ptu_yearly) / 12).toLocaleString()}/mo</div>
                        <div className="pt-2 border-t border-indigo-200">
                          <strong>Annual Savings (1-Year vs On-Demand):</strong> ${((calculations.ptuNeeded * currentPricing.ptu_hourly * 730 * 12) - (calculations.ptuNeeded * currentPricing.ptu_yearly)).toLocaleString()}
                          <div className="text-xs text-green-600">{currentPricing.officialPricing?.discount?.yearlyVsHourly || 70}% saved with 1-year commitment</div>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="mt-4 p-3 bg-white rounded-lg border border-indigo-200">
                    <div className="flex items-start gap-2">
                      <Info className="h-4 w-4 text-indigo-600 mt-0.5" />
                      <div className="text-sm text-indigo-800">
                        <strong>Pricing Source:</strong> Live rates from Azure Retail Prices API with official reservation overrides. On-demand = hourly × 730 hours/month. Monthly reservation and 1-Year reservation are separate Azure commitment tiers. Azure does not offer a 3-year PTU reservation.
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}

              </TabsContent>
            </Tabs>
          </div>
        )}



        {/* Footer */}
        <footer className="mt-8 pt-6 border-t border-gray-200">
          <div className="text-center space-y-3">
            <p className="text-sm text-gray-600">
              Made with ❤️ for the Azure community
            </p>
            <div className="flex items-center justify-center gap-4 text-sm">
              <a href="https://github.com/ricmmartins/azureptucalc" 
                 target="_blank" rel="noopener noreferrer" 
                 className="inline-flex items-center gap-1.5 text-gray-500 hover:text-gray-800 transition-colors">
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor"><path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z"/></svg>
                Open Source on GitHub
              </a>
              <span className="text-gray-300">|</span>
              <a href="https://github.com/ricmmartins/azureptucalc/blob/main/docs/USER_GUIDE.md" 
                 target="_blank" rel="noopener noreferrer" 
                 className="inline-flex items-center gap-1.5 text-gray-500 hover:text-gray-800 transition-colors">
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"></path><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"></path></svg>
                User Guide
              </a>
              <span className="text-gray-300">|</span>
              <a href="https://github.com/ricmmartins/azureptucalc/blob/main/CHANGELOG.md" 
                 target="_blank" rel="noopener noreferrer" 
                 className="inline-flex items-center gap-1.5 text-gray-500 hover:text-gray-800 transition-colors">
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>
                Changelog
              </a>
              <span className="text-gray-300">|</span>
              <a href="https://azure.microsoft.com/en-us/pricing/details/cognitive-services/openai-service/"
                 target="_blank" rel="noopener noreferrer" 
                 className="text-gray-500 hover:text-gray-800 transition-colors">
                Official Azure Pricing
              </a>
            </div>
            <p className="text-xs text-gray-400 max-w-2xl mx-auto">
              Pricing estimates are based on publicly available Azure pricing data and may not reflect negotiated rates, 
              regional variations, or the latest pricing changes. Always verify with the{' '}
              <a href="https://azure.microsoft.com/en-us/pricing/details/cognitive-services/openai-service/" 
                 target="_blank" rel="noopener noreferrer" className="text-blue-500 hover:text-blue-700 underline">
                official Azure pricing page
              </a>{' '}
              before making purchasing decisions.
            </p>
          </div>
        </footer>
      </div>

      {/* Onboarding Components */}
      <WelcomeModal 
        isOpen={showWelcomeModal}
        onClose={handleCloseWelcome}
        onStartTour={handleStartTour}
      />
      
      <GuidedTour
        isActive={showGuidedTour}
        onComplete={handleCompleteTour}
        onSkip={handleSkipTour}
        onPopulateSampleData={populateSampleData}
      />
    </div>
    )}
    </>
  );
}

export default App;
