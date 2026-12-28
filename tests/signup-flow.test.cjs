const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const root = process.env.SIGNUP_TEST_ROOT || process.cwd();
const read = name => fs.readFileSync(root + '/' + name, 'utf8');

// Construct only the DOM elements that actually exist in each HTML document.
// A missing element remains null, so the deployed null.submit error is reproduced.
function load(page = 'index.html') {
  const html = read(page);
  const elements = new Map();
  const formMatch = html.match(/<form\b([^>]*)>/);
  const attrs = tag => Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map(m => [m[1], m[2]]));
  const navigations = [];
  let nativeSubmissions = 0;
  let form;
  for (const match of html.matchAll(/<(input|span|form)\b([^>]*)>/g)) {
    const a = attrs(match[2]);
    const element = {...a, value:a.value || '', firstChild:{nodeValue:' '}, focus(){}};
    if (a.id) elements.set(a.id, element);
    if (match[1] === 'form') form = element;
  }
  if (form) {
    form.action = new URL(attrs(formMatch[1]).action, 'https://grimsyntaxcloud.github.io/Signup-form/').href;
    form.submit = () => { nativeSubmissions++; };
  }
  const window = {location:{assign:url => navigations.push(url)}};
  const context = vm.createContext({document:{getElementById:id => elements.get(id) || null}, window});
  for (const script of html.matchAll(/<script\b[^>]*src="([^"]+)"[^>]*><\/script>/g)) {
    vm.runInContext(read(script[1]), context, {filename:script[1]});
  }
  if (window.onload) window.onload();
  function submitForm() {
    let prevented = false;
    const event = {preventDefault(){prevented=true;}};
    if (form.onsubmit) form.onsubmit(event);
    if (!prevented) form.submit();
  }
  return {
    elements, navigations,
    nativeSubmissions:() => nativeSubmissions,
    fill(values) { for (const [key,value] of Object.entries(values)) elements.get(key).value=value; },
    clickSignup() {
      const button=elements.get('sign_up');
      if (button.onclick) button.onclick({preventDefault(){}});
      if (button.type==='submit') submitForm();
    },
    submitEvent:submitForm,
  };
}
const valid = {email:'audit@example.invalid',email2:'audit@example.invalid',first_name:'Audit'};

test('valid click reaches confirmation without a native form request or input URL data', () => {
  const app=load();app.fill(valid);app.clickSignup();
  assert.deepEqual(app.navigations,['https://grimsyntaxcloud.github.io/Signup-form/signup.html']);
  assert.equal(app.nativeSubmissions(),0);
});
test('blank click stays on form and explains all required fields', () => {
  const app=load();app.clickSignup();
  assert.deepEqual(app.navigations,[]);assert.equal(app.nativeSubmissions(),0);
  for(const id of ['email_error','email_error2','first_name_error']) assert.match(app.elements.get(id).firstChild.nodeValue,/Please enter/);
});
test('mismatched email stays on form', () => {
  const app=load();app.fill({...valid,email2:'different@example.invalid'});app.clickSignup();
  assert.deepEqual(app.navigations,[]);assert.equal(app.nativeSubmissions(),0);
  assert.match(app.elements.get('email_error2').firstChild.nodeValue,/does not match/);
});
test('form submit event validates blank fields without native submission', () => {
  const app=load();app.submitEvent();
  assert.deepEqual(app.navigations,[]);assert.equal(app.nativeSubmissions(),0);
  assert.match(app.elements.get('email_error').firstChild.nodeValue,/Please enter/);
});
test('valid form submit event follows the same confirmation flow without input URL data', () => {
  const app=load();app.fill(valid);app.submitEvent();
  assert.deepEqual(app.navigations,['https://grimsyntaxcloud.github.io/Signup-form/signup.html']);
  assert.equal(app.nativeSubmissions(),0);
});
test('confirmation page loads without errors from absent form controls', () => {
  assert.doesNotThrow(()=>load('signup.html'));
});
test('native fallback does not serialize visitor-entered fields if validation JavaScript fails', () => {
  for (const id of ['email', 'email2', 'first_name', 'sign_up']) {
    const app = load();
    assert.equal(app.elements.get(id).name, undefined);
  }
});
