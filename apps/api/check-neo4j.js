const neo4j = require('neo4j-driver');
async function run() {
  const driver = neo4j.driver('bolt://localhost:7687', neo4j.auth.basic('neo4j', 'agentrade_neo4j_secret'));
  const session = driver.session();
  try {
    const result = await session.run('MATCH (a:Article)-[:LOCATED_IN]->(l:Location) RETURN count(a) as count');
    console.log('GeoNodes count:', result.records[0].get('count').toNumber());
  } catch (err) {
    console.log('Neo4j not available or failed:', err.message);
  } finally {
    await session.close();
    await driver.close();
  }
}
run();
