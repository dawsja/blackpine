import test from 'node:test'
import assert from 'node:assert/strict'
import {dayLength,weatherAt} from '../src/wild/weather.js'
import {Expedition} from '../src/wild/simulation.js'

test('Daylight, dusk and moonlight cycle independently of the showers',()=>{
  const at=h=>weatherAt(((h-8.25+24)%24)*dayLength/24,91)
  assert.equal(at(0).clock,'00:00')
  assert.equal(at(13.5).clock,'13:30')
  assert.ok(at(12).elevation>at(9).elevation)
  assert.ok(at(9).azimuth>0&&at(15).azimuth<0)
  assert.ok(at(5.25).dusk>.95&&at(18.75).dusk>.95)
  assert.ok(at(23).night===1&&at(23).day===0)
  assert.equal(weatherAt(dayLength,91).clock,'08:15')
})
test('Rain is preceded by clouds and followed by a wet road, and transitions never jump',()=>{
  const fields=['day','dusk','night','rain','wet','cloud','wind']
  for(const seed of [1,91,136,3807444,99999999]){
    let prev=weatherAt(0,seed),rain=0,dryDown=0,buildUp=0
    assert.equal(prev.rain,0)
    for(let i=1;i<4*dayLength*10;i++){
      const next=weatherAt(i/10,seed)
      for(const k of fields){
        assert.ok(next[k]>=0&&next[k]<=1,k)
        assert.ok(Math.abs(next[k]-prev[k])<.015,k+' discontinuity at '+i/10)
      }
      if(next.rain>.01){assert.ok(next.cloud>.84);rain++}
      if(next.wet>.5&&next.rain===0)dryDown++
      if(next.wet===0&&next.cloud>.62&&next.rain===0)buildUp++
      prev=next
    }
    assert.ok(buildUp>100&&rain>500&&dryDown>100)
  }
})
test('Jumping directly to a saved time reproduces the same front and clock',()=>{
  const w=weatherAt(18,91)
  weatherAt(178,91,w)
  assert.deepEqual(w,weatherAt(178,91))
  assert.notDeepEqual(w,weatherAt(178,48294))
  assert.equal(w.clock,'12:12')
})
test('The lamp can be overridden on foot or in the vehicle and returns to auto on reset',()=>{
  const s=new Expedition({height:()=>0})
  s.phase='ground'
  s.weather=weatherAt(30,91)
  s.press('KeyL');assert.equal(s.lamp,true)
  s.press('KeyL');assert.equal(s.lamp,false)
  s.press('KeyL');assert.equal(s.lamp,null)
  s.phase='drive';s.vehicle={};s.weather=weatherAt(800,91)
  s.press('KeyL');assert.equal(s.lamp,false)
  s.reset();assert.equal(s.lamp,null)
})
