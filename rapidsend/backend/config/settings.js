const DEFAULT_SETTINGS = {
  min_delay: '15',
  max_delay: '45',
  batch_size: '50',
  batch_break: '300',
  daily_limit: '800',
  night_mode: 'true',
  night_start: '22',
  night_end: '9',
  max_retries: '3',
  send_timeout: '30',
  company_name: 'Our Pharma Company',
  business_description: '',
  anthropic_api_key: ''
};

const VALIDATION_RULES = {
  min_delay:    { min: 5,   max: 300,  type: 'number' },
  max_delay:    { min: 10,  max: 600,  type: 'number' },
  batch_size:   { min: 5,   max: 500,  type: 'number' },
  batch_break:  { min: 30,  max: 1800, type: 'number' },
  daily_limit:  { min: 10,  max: 5000, type: 'number' },
  night_start:  { min: 0,   max: 23,   type: 'number' },
  night_end:    { min: 0,   max: 23,   type: 'number' },
  max_retries:  { min: 1,   max: 10,   type: 'number' },
  send_timeout: { min: 10,  max: 120,  type: 'number' },
  night_mode:   { type: 'boolean' },
  company_name: { type: 'string', maxLength: 200 },
  business_description: { type: 'string', maxLength: 1000 },
  anthropic_api_key: { type: 'string', maxLength: 500 }
};

const PRESETS = {
  safe: {
    min_delay: '30', max_delay: '90', batch_size: '25',
    batch_break: '600', daily_limit: '400', night_mode: 'true'
  },
  balanced: {
    min_delay: '15', max_delay: '45', batch_size: '50',
    batch_break: '300', daily_limit: '800', night_mode: 'true'
  },
  fast: {
    min_delay: '8', max_delay: '20', batch_size: '100',
    batch_break: '120', daily_limit: '1500', night_mode: 'false'
  }
};

function validateSetting(key, value) {
  const rule = VALIDATION_RULES[key];
  if (!rule) return true;
  if (rule.type === 'number') {
    const num = Number(value);
    if (isNaN(num)) return false;
    if (rule.min !== undefined && num < rule.min) return false;
    if (rule.max !== undefined && num > rule.max) return false;
  }
  if (rule.type === 'string' && rule.maxLength) {
    if (String(value).length > rule.maxLength) return false;
  }
  return true;
}

module.exports = { DEFAULT_SETTINGS, VALIDATION_RULES, PRESETS, validateSetting };
