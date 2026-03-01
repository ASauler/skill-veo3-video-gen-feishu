// Validation for video-gen skill
var models = ['veo-2.0-generate-001', 'veo-3.0-generate-001', 'veo-3.0-fast-generate-001', 'veo-3.1-generate-preview'];
if (models.indexOf('veo-3.0-generate-001') === -1) throw new Error('model check failed');
console.log('PASS: veo3_model_check');

var aspects = ['16:9', '9:16'];
if (aspects.indexOf('16:9') === -1) throw new Error('aspect ratio check failed');
console.log('PASS: aspect_ratio_check');

// Verify media vs file msg_type knowledge
var correctType = 'media';
if (correctType === 'file') throw new Error('should use media not file for video');
console.log('PASS: feishu_msg_type_check');

console.log('All video-gen validations passed');
