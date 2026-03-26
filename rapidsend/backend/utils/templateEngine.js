/**
 * Template engine for message personalization.
 * Supported variables: {Name}, {FullName}, {Phone}, {City}, {Company}, {Date}, {Time}
 * Case-insensitive matching. Fallback to phone if name missing.
 */

function personalize(template, contact) {
  if (!template) return '';
  const now = new Date();
  const dateStr = now.toLocaleDateString('en-IN', {
    day: 'numeric', month: 'long', year: 'numeric'
  });
  const timeStr = now.toLocaleTimeString('en-IN', {
    hour: '2-digit', minute: '2-digit', hour12: true
  });

  const firstName = contact.name
    ? String(contact.name).split(' ')[0]
    : (contact.phone || 'Friend');

  const fullName = contact.name || contact.phone || 'Friend';

  const variables = {
    'name': firstName,
    'fullname': fullName,
    'phone': contact.phone || '',
    'city': contact.city || '',
    'company': contact.company || '',
    'date': dateStr,
    'time': timeStr
  };

  // Case-insensitive replacement
  return template.replace(/\{(\w+)\}/gi, (match, key) => {
    const val = variables[key.toLowerCase()];
    return val !== undefined ? val : match;
  });
}

function validateTemplate(template) {
  const warnings = [];
  const validVars = ['name', 'fullname', 'phone', 'city', 'company', 'date', 'time'];
  const usedVars = [];

  const matches = template.match(/\{(\w+)\}/gi) || [];
  for (const match of matches) {
    const key = match.replace(/[{}]/g, '').toLowerCase();
    if (!validVars.includes(key)) {
      warnings.push(`Unknown variable: ${match}`);
    } else {
      usedVars.push(key);
    }
  }

  return { valid: warnings.length === 0, warnings, usedVars };
}

function getPreview(template, contacts) {
  if (!contacts || contacts.length === 0) {
    return [personalize(template, { name: 'Sample Contact', phone: '9876543210', city: 'Mumbai' })];
  }
  return contacts.slice(0, 3).map(c => personalize(template, c));
}

module.exports = { personalize, validateTemplate, getPreview };
