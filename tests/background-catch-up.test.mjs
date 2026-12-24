import test from 'node:test';
import assert from 'node:assert/strict';
import {createBackgroundClock} from '../src/background-clock.js';

const hidden={hidden:true,blocked:false,pauseWhenHidden:false},shown={hidden:false,blocked:false,pauseWhenHidden:false},held={...shown,blocked:true};
const drain=(clock,mode=shown,seconds=0)=>{let n=0;for(let i=0;i<5000;i++)n+=clock.take(seconds,mode);return n;};
const near=(a,b)=>assert.ok(Math.abs(a-b)<.001,`${a} should be ${b}`);

test('a slow background timer still plays the whole minute it reports',()=>{
  const clock=createBackgroundClock();let played=0;
  for(let i=0;i<60;i++){const n=clock.take(60,hidden);assert.ok(n<=60,'the engine accepts at most 60 seconds at once');played+=n;}
  near(played,3600);
});
test('opening a window during catch-up holds the remaining time instead of dropping it',()=>{
  const clock=createBackgroundClock();let played=clock.take(600,hidden);
  played+=clock.take(.016,shown);
  for(let i=0;i<100;i++)assert.equal(clock.take(.016,held),0,'nothing plays while the window is open');
  played+=drain(clock);
  near(played,600.016);
});
test('time spent paused is never added',()=>{
  const clock=createBackgroundClock();clock.take(.016,shown);
  for(let i=0;i<10;i++)assert.equal(clock.take(60,{...hidden,blocked:true}),0);
  for(let i=0;i<10;i++)assert.equal(clock.take(60,{...hidden,pauseWhenHidden:true}),0);
  assert.equal(drain(clock),0);
});
test('when the game itself stops, the time after that stop is forgotten',()=>{
  const clock=createBackgroundClock();clock.take(600,hidden);clock.forget();
  assert.equal(drain(clock),0);
});
test('ordinary frames are unchanged and long visible gaps stay capped',()=>{
  const clock=createBackgroundClock();near(clock.take(.016,shown),.016);assert.equal(clock.live,true);
  near(clock.take(30,shown),.25);assert.equal(clock.live,false);
});
