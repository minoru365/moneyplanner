import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { parseImportCsv } from './lib/csvImportParse.ts'

const html=readFileSync(new URL('./site/importer/index.html',import.meta.url),'utf8')
const core=html.split('<script>')[1].split('const $=')[0]
const {parse,csv,sample,reference,duplicate,readAnswer}=vm.runInNewContext(core+';({parse,csv,sample,reference,duplicate,readAnswer})')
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

test('direct CSV round trips through review without automatic approval',()=>{
 const rows=make()
 rows[0].state='出力する'
 rows[0].values[5]='青空,"店"'
 rows[0].values[7]='=1+2'
 const output=csv(rows)
 for(const input of [output,'```csv\n'+output+'```']){
  const batch=readAnswer(input)
  assert.equal(batch[0].state,'保留')
  assert.throws(()=>csv(batch))
  batch[0].state='出力する'
  assert.equal(csv(batch),output)
  assert.deepEqual(parseImportCsv(csv(batch)).errors,[])
 }
 assert.equal(readAnswer(JSON.stringify(sample)).length,4)
})
test('reject header mismatch, malformed and oversized CSV batches',()=>{
 const header='日付,種別,口座,カテゴリ,内訳,店舗,金額,メモ,ポイント\n'
 const line='2026-10-04,支出,現金,食費,,店,200,,0'
 for(const bad of [header, line, header+line+',',header+line+'\n'+line.slice(2,10),
  header+line.replace('店','"店'),header+(line+'\n').repeat(501)]){
  assert.throws(()=>readAnswer(bad))
 }
 const rows=readAnswer(header+line.replace('200','-1'))
 rows[0].state='出力する'
 assert.throws(()=>csv(rows))
})

test('Gemini download matches the shared NANBO instructions',()=>{
 const skill=readFileSync(new URL('./site/importer/SKILL.md',import.meta.url),'utf8').replaceAll('\r\n','\n')
 const prompt=html.split("$('prompt').value=`")[1].split('`')[0]
 const header=html.match(/const header='([^']+)'/)[1]
 assert.match(skill,/^---\nname: nanbo-import\ndescription: [^\n]+\n---\n\n/)
 assert.equal(skill.split('\n---\n\n')[1].trim(),prompt.replace('${header}',header).replaceAll('\r\n','\n'))
 assert.match(html,/href="SKILL.md" download="SKILL.md"/)
 assert.doesNotMatch(html,/gemini\.google\.com\/gems\//)
})

test('project setup replaces custom GPTs and links Claude file help',()=>{
 assert.doesNotMatch(html,/chatgpt\.com\/gpts|creating-and-editing-gpts|コードインタープリター/)
 assert.match(html,/10169521-projects-in-chatgpt/)
 assert.match(html,/プロジェクト設定/)
 assert.match(html,/12111783-create-and-edit-files-with-claude/)
})
