import React, { useState, useEffect, useMemo } from 'react';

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
  REGION_MODEL_AVAILABILITY, getRegionsByZone, isGovernmentRegion, getProvisionedDeployments
} from "./regionModelAvailability.js";
import { getThroughputPerPTU, normalizeTPM, splitWeightedTPM, toDeployablePTU } from './ptuSizing.js';
import ExternalPricingService from './ExternalPricingService.js';
import ExportService from './ExportService.js';

import { announceToScreenReader } from './components/AccessibilityEnhancements';
import GuidedTour from './components/GuidedTour';
import QualificationWizard from './components/QualificationWizard';
import { AdvancedSettings } from './components/calculator/AdvancedSettings';
import { CurrentPrices, DeploymentConfig } from './components/calculator/DeploymentConfig';
import { OptimizationPage } from './components/calculator/OptimizationPage';
import { ReferencePage } from './components/calculator/ReferencePage';
import { ResultDetails } from './components/calculator/ResultDetails';
import { ResultBar, ResultSummary } from './components/calculator/ResultSummary';
import { PriceStatus, SiteFooter, SiteHeader } from './components/calculator/SiteHeader';
import { ThroughputDialog } from './components/calculator/Throughput';
import { TrafficInput } from './components/calculator/TrafficInput';
import { DEPLOYMENT_LABELS } from './components/calculator/format';
import { useTheme, useView } from './components/calculator/hooks';
import './App.css';

const DEFAULT_MODEL = 'gpt-6-sol';
const DEFAULT_REGION = 'eastus';

function App() {
  // Layout state: page, traffic source, open option groups and result tab
  const [view, navigate] = useView();
  const [theme, toggleTheme] = useTheme();
  const [trafficPath, setTrafficPath] = useState('logs');
  const [openSections, setOpenSections] = useState({ spillover: false, priority: false, custom: false });
  const [resultTab, setResultTab] = useState('costs');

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
  const [showGuidedTour, setShowGuidedTour] = useState(false);
  const [showReadmeModal, setShowReadmeModal] = useState(false);

  // Onboarding handlers
  const handleQualificationComplete = () => {
    setShowQualificationWizard(false);
    localStorage.setItem('azurePTUQualificationCompleted', 'true');
    localStorage.setItem('azurePTUOnboardingCompleted', 'true');
  };

  const handleQualificationSkip = () => {
    setShowQualificationWizard(false);
    localStorage.setItem('azurePTUQualificationCompleted', 'true');
    localStorage.setItem('azurePTUOnboardingCompleted', 'true');
  };

  const handleStartTour = () => {
    setShowQualificationWizard(false);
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
  
  // Show the page and open the group that holds the element a tour step points to
  const prepareTourStep = (stepId) => {
    navigate(stepId === 'optimization' ? 'optimization' : 'calculator');
    if (stepId === 'model-kql' || stepId === 'usage-data') setTrafficPath('logs');
    if (stepId === 'advanced') setOpenSections(prev => ({ ...prev, custom: true }));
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
    return navigator.clipboard.writeText(kqlQuery).then(() => true).catch(err => {
      console.error('Failed to copy KQL query:', err);
      return false;
    });
  };

  const clearInputs = (fields) => {
    setFormData(prev => ({ ...prev, ...Object.fromEntries(fields.map(field => [field, 0])) }));
  };

  const toggleCustomPricing = (enabled) => {
    if (enabled && customPricing.paygo_input === '' && customPricing.paygo_output === '') {
      setCustomPricing({
        paygo_input: currentPricing.paygo_input ?? '',
        paygo_output: currentPricing.paygo_output ?? '',
        ptu_hourly: currentPricing.ptu_hourly,
        ptu_monthly: currentPricing.ptu_monthly,
        ptu_yearly: currentPricing.ptu_yearly
      });
    }
    setUseCustomPricing(enabled);
  };

  const resetCustomPricing = () => {
    const official = calculateOfficialPTUPricing(selectedRegion, selectedDeployment);
    const tokens = getTokenPricing(selectedModel, selectedDeployment);
    setCustomPricing({
      paygo_input: tokens.input,
      paygo_output: tokens.output,
      ptu_hourly: official.hourly,
      ptu_monthly: official.reservationMonthly || 260,
      ptu_yearly: official.yearly || 2652
    });
  };

  // Results stay on screen, marked as updating, during the short recalculation delay
  const isCurrent = calculations.calculationKey === calculationKey && !isCalculating;
  const resultState = !hasValidData ? 'empty'
    : !scenarioPricing.available ? 'unavailable'
      : isCurrent ? (calculations.paygoBreakdown ? 'ready' : 'error')
        : calculations.paygoBreakdown ? 'updating' : 'loading';
  const hasResults = resultState === 'ready' || resultState === 'updating';
  const sizedPTU = calculations.calculationKey === calculationKey ? calculations.ptuNeeded : null;

  const modelName = enhancedModelConfig.models[selectedModel]?.name || selectedModel;
  const selectionLabel = `${modelName}, ${DEPLOYMENT_LABELS[selectedDeployment]}, ${REGION_MODEL_AVAILABILITY[selectedRegion]?.displayName || selectedRegion}`;

  return (
    <>
      <div className="min-h-screen">
        <a href="#main" onClick={(event) => { event.preventDefault(); document.getElementById('main')?.focus(); }} className="sr-only focus:not-sr-only">Skip to content</a>
        <SiteHeader
          view={showQualificationWizard ? null : view}
          onNavigate={() => setShowQualificationWizard(false)}
          onOpenWizard={() => { setShowQualificationWizard(true); window.scrollTo(0, 0); }}
          onStartTour={handleStartTour}
          theme={theme}
          onToggleTheme={toggleTheme}
          accessibilityMode={accessibilityMode}
          onToggleAccessibility={setAccessibilityMode}
        />
        <PriceStatus
          livePricingData={livePricingData}
          pricingStatus={pricingStatus}
          currentPricing={currentPricing}
          onRefresh={refreshPricingData}
        />

        <main id="main" tabIndex={-1} className="outline-none">
          {showQualificationWizard ? (
            <QualificationWizard onComplete={handleQualificationComplete} onSkip={handleQualificationSkip} />
          ) : view === 'optimization' ? (
            <OptimizationPage
              inputs={optimizationInputs}
              onChange={(change) => setOptimizationInputs(prev => ({ ...prev, ...change }))}
              state={resultState}
              calculations={hasValidData ? calculations : {}}
              basePTUs={formData.basePTUs}
              throughput={getCurrentModelThroughput()}
              priorityPricing={priorityPricing}
              selectedModel={selectedModel}
              selectedDeployment={selectedDeployment}
              selectionLabel={selectionLabel}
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
          ) : view === 'reference' ? (
            <ReferencePage
              currentPricing={currentPricing}
              isRefreshing={pricingStatus.isLoading || isLoadingExternalPricing}
              onRefresh={refreshPricingData}
              calculations={hasValidData ? calculations : {}}
              selectedModel={selectedModel}
              selectedRegion={selectedRegion}
              selectedDeployment={selectedDeployment}
              selectionLabel={selectionLabel}
            />
          ) : (
            <div className="wrap pt-6 sm:pt-9">
              <div className="grid items-start gap-x-14 gap-y-8 min-[861px]:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
                <div className="grid min-w-0 gap-6">
                  <div>
                    <h1 className="text-balance text-3xl font-bold leading-[1.1] tracking-tight sm:text-4xl">PTU or pay-as-you-go?</h1>
                    <p className="mt-2 text-[17px] text-muted-foreground">
                      Compare PAYGO, PTU, and spillover costs for your real Azure OpenAI traffic.
                    </p>
                  </div>
                  <DeploymentConfig
                    models={getAvailableModels()}
                    regions={getAvailableRegions()}
                    selectedModel={selectedModel}
                    selectedRegion={selectedRegion}
                    selectedDeployment={selectedDeployment}
                    offeredDeployments={offeredDeployments}
                    onModelChange={setSelectedModel}
                    onRegionChange={setSelectedRegion}
                    onDeploymentChange={setSelectedDeployment}
                    outputWeight={getModelOutputWeight()}
                    throughput={getCurrentModelThroughput()}
                    retirementDate={retirementDate}
                    listedDeployments={listedDeployments}
                    isListed={isListedForProvisioned}
                    isGovernment={isGovernmentRegionSelected}
                  >
                    <CurrentPrices
                      selectedModel={selectedModel}
                      selectedDeployment={selectedDeployment}
                      currentPricing={currentPricing}
                      paygoAvailable={paygoAvailable}
                      useCustomPricing={useCustomPricing}
                    />
                  </DeploymentConfig>
                  <TrafficInput
                    path={trafficPath}
                    onPathChange={setTrafficPath}
                    formData={formData}
                    onInputChange={handleInputChange}
                    onClearFields={clearInputs}
                    kqlQuery={kqlQuery}
                    onCopyQuery={copyKQLQuery}
                    onShowThroughput={() => setShowReadmeModal(true)}
                    outputWeight={getModelOutputWeight()}
                    modelName={modelName}
                    tpmSourceLabel={tpmSourceLabel()}
                    validationWarnings={getPTUValidationWarnings()}
                  />
                  <AdvancedSettings
                    openSections={openSections}
                    onToggleSection={(id, open) => setOpenSections(prev => (prev[id] === open ? prev : { ...prev, [id]: open }))}
                    formData={formData}
                    onInputChange={handleInputChange}
                    processingInputs={processingInputs}
                    onProcessingChange={(field, value) => setProcessingInputs(prev => ({ ...prev, [field]: value }))}
                    isLatencyCritical={optimizationInputs.isLatencyCritical}
                    onLatencyChange={(isLatencyCritical) => setOptimizationInputs(prev => ({ ...prev, isLatencyCritical }))}
                    priorityPricing={priorityPricing}
                    useCustomPricing={useCustomPricing}
                    onToggleCustomPricing={toggleCustomPricing}
                    customPricing={customPricing}
                    onCustomPricingChange={handleCustomPricingChange}
                    onResetCustomPricing={resetCustomPricing}
                    onLoadOfficialPricing={loadOfficialPricing}
                    officialPricing={getCurrentPricing(true)}
                    isLoadingPrices={pricingStatus.isLoading}
                    selectedModel={selectedModel}
                    selectedDeployment={selectedDeployment}
                  />
                </div>
                <ResultSummary
                  state={resultState}
                  calculations={calculations}
                  scenarioReason={scenarioPricing.reason}
                  sizedPTU={sizedPTU}
                  processingInputs={processingInputs}
                  selectionLabel={selectionLabel}
                  onUseSample={() => { setTrafficPath('logs'); populateSampleData(); }}
                  onExportCSV={handleExportCSV}
                  onExportJSON={handleExportJSON}
                  notice={resultState === 'error' ? null : calculations.exportError}
                />
              </div>
              {hasResults && (
                <div className="mt-10">
                  <ResultDetails
                    tab={resultTab}
                    onTabChange={setResultTab}
                    calculations={calculations}
                    formData={formData}
                    processingInputs={processingInputs}
                    selectedModel={selectedModel}
                    selectedRegion={selectedRegion}
                  />
                </div>
              )}
              <ResultBar
                state={resultState}
                calculations={calculations}
                sizedPTU={sizedPTU}
                processingInputs={processingInputs}
              />
            </div>
          )}
        </main>
        <SiteFooter />
      </div>

      <ThroughputDialog open={showReadmeModal} onOpenChange={setShowReadmeModal} selectedModel={selectedModel} />
      <GuidedTour
        isActive={showGuidedTour}
        onComplete={handleCompleteTour}
        onSkip={handleSkipTour}
        onPopulateSampleData={populateSampleData}
        onStepChange={prepareTourStep}
      />
    </>
  );
}

export default App;
