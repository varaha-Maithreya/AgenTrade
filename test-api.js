const fetch = require('node-fetch');

async function testAPI() {
  try {
    console.log('Testing direct API call...');
    const directResponse = await fetch('http://localhost:3001/api/overview', {
      headers: { 'X-TRADER-KEY': 'your_secure_trader_key_here' }
    });
    console.log('Direct API status:', directResponse.status);
    const directData = await directResponse.json();
    console.log('Direct API response:', JSON.stringify(directData, null, 2));
    
    console.log('\nTesting proxied API call...');
    const proxiedResponse = await fetch('http://localhost:3000/api/overview', {
      headers: { 'X-TRADER-KEY': 'your_secure_trader_key_here' }
    });
    console.log('Proxied API status:', proxiedResponse.status);
    const proxiedData = await proxiedResponse.json();
    console.log('Proxied API response:', JSON.stringify(proxiedData, null, 2));
  } catch (error) {
    console.error('Error:', error.message);
  }
}

testAPI();