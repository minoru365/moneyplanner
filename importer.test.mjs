import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { parseImportCsv } from './lib/csvImportParse.ts'

const html=readFileSync(new URL('./site/importer/index.html',import.meta.url),'utf8')
const core=html.split('<script>')[1].split('const $=')[0]
const {parse,csv,sample,reference,duplicate}=vm.runInNewContext(core+';({parse,csv,sample,reference,duplicate})')
const make=()=>parse(JSON.stringify(sample))
test('NANBO parser round trip and local suggestions',()=>{
 const rows=make()
 assert.throws(()=>csv(rows))
 rows[0].state=rows[3].state='出力する'
 rows[0].values[7]='=SUM(1,2)"'
 rows[0].values[8]='120'
 const output=csv(rows)
 assert.equal(csv(rows),output)
 assert.ok(output.includes("'=SUM"))
 const result=parseImportCsv(output)
 assert.deepEqual(result.errors,[])
 assert.equal(result.rows.length,2)
 assert.equal(result.rows[0].amount,1280)
 assert.equal(result.rows[0].memo,rows[0].values[7])
 assert.equal(result.rows[0].points,120)
 assert.equal(result.rows[1].type,'income')
 assert.ok(reference(output)[0].has('カード'))
 assert.throws(()=>reference('invalid'))
})
test('reject whole malformed batch and detect repeats',()=>{
 assert.throws(()=>parse(JSON.stringify([...sample,[]])))
 assert.throws(()=>parse(JSON.stringify(Array(501).fill(sample[0]))))
 const rows=make()
 assert.ok(duplicate(rows[0],rows))
 assert.ok(!duplicate(rows[3],rows))
})
test('invalid values cannot export even if selected',()=>{
 for(const [i,v] of [[0,'2026-02-29'],[1,'振替'],[1,'不明'],[2,''],[3,''],[6,'-1'],[6,'1.5'],[6,'100000001'],[8,'100000000'],[7,"'=a"]]){
  const rows=make()
  rows[0].state='出力する'
  rows[0].values[i]=v
  assert.throws(()=>csv(rows))
 }
})
