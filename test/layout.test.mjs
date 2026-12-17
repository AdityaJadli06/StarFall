import test from 'node:test';
import assert from 'node:assert/strict';
import { MAPS, rayBox, eye } from '../shared.js';
import { Match } from '../match.mjs';
import { Navigation, occlusion } from '../navigation.mjs';

const clearance=(a,b)=>Math.hypot(
  Math.max(Math.abs(a.x-b.x)-(b.w+(a.w||0))*.5,0),
  Math.max(Math.abs(a.z-b.z)-(b.d+(a.d||0))*.5,0)
);
const arenas=MAPS.filter((_,i)=>i!==3);

test('each enlarged deck has safe clearances and accessible raised platforms',()=>{
  const previous=[56,60,52,44];
  for(const [i,map] of MAPS.entries()){
    const {size,boxes,spawns,name}=map;
    if(i<4)assert.ok((size*2)**2 >= 2.5*previous[i]**2,name);
    else assert.ok(size>=46,name);
    for(const [n,b] of boxes.entries()){
      assert.ok(b.h>0 && b.h<9 && b.w>0 && b.d>0,name);
      const limit=Math.max(Math.abs(b.x)+b.w/2,Math.abs(b.z)+b.d/2);
      assert.ok(limit<=size-2,name+' perimeter');
      for(const c of boxes.slice(n+1)){
        assert.ok(clearance(c,b)>=2,name+' corridor '+n);
      }
      for(const p of spawns.flat())assert.ok(clearance(p,b)>=1.5,name+' spawn');
    }
  }
});

test('competition layouts mirror both teams, shield spawn areas and keep sites open',()=>{
  for(const {name,boxes,sites,spawns} of arenas){
    for(const b of boxes){
      const twin=boxes.some(c=>c.x===-b.x && c.z===-b.z &&
        c.w===b.w && c.d===b.d && c.h===b.h);
      assert.ok(twin,name+' missing counterpart');
      for(const site of sites)assert.ok(clearance(site,b)>=4,name+' site');
    }
    for(const [i,p] of spawns[0].entries()){
      const opposite=spawns[1][i];
      assert.ok(p.x===-opposite.x && p.z===-opposite.z,name);
      const o={...p,y:eye(p)};
      assert.ok(occlusion(boxes,o,{x:0,y:0,z:1})>6,name+' view from spawn');
      for(const q of spawns[1]){
        assert.ok(occlusion(boxes,o,{x:q.x-p.x,y:0,z:q.z-p.z})<1,name+' spawn separation');
      }
    }
  }
});

test('every midfield lane connects spawns and both sites, and defensive posts are reachable',()=>{
  for(const map of arenas){
    const nav=new Navigation(map);
    function check(a,b){
      const visited=new Set();
      while(a!==b){
        assert.ok(!visited.has(a),map.name+' route loop');
        visited.add(a);
        const c=nav.next(a,b);
        assert.ok(nav.clear(a,c),map.name+' segment blocked');
        a=c;
      }
    }
    for(const sign of [-1,1]){
      const team=sign===1?0:1;
      for(const lane of map.crossings){
        const mid={x:sign*lane,z:0};
        for(const start of map.spawns[team])check(start,mid);
        check(mid,map.sites[1-team]);
      }
      for(const [i,[x,z]] of map.posts.entries()){
        const post={x:x*sign,z:z*sign};
        check(map.spawns[1-team][i],post);
        check(post,map.sites[1-team]);
      }
    }
  }
});

test('Luna targets move along unobstructed tracks at three distinct distances',()=>{
  const map=MAPS[3],nav=new Navigation(map);
  const game=new Match('training',3,[[],[]]);
  game.begin();
  assert.equal(new Set(map.tracks.map(([,z])=>z)).size,3);
  const min=[],max=[];
  for(const [i,[x,z,r]] of map.tracks.entries()){
    assert.ok(nav.clear({x:x-r,z},{x:x+r,z}));
    min[i]=max[i]=x;
  }
  for(let frame=0;frame<720;frame++){
    game.tick(1/60);
    for(const [i,p] of game.players.entries()){
      const [x,z,r]=map.tracks[i];
      assert.ok(Math.abs(p.z-z)<1e-5 && Math.abs(p.x-x)<=r+.5);
      min[i]=Math.min(min[i],p.x);
      max[i]=Math.max(max[i],p.x);
    }
  }
  for(const [i,[,,r]] of map.tracks.entries())assert.ok(max[i]-min[i]>r*1.45);
});

test('box intersections handle parallel, clipped, backward and vertical rays',()=>{
  const box={x:10,z:-8,w:2,d:4,h:3};
  const o={x:0,y:1,z:-8};
  assert.equal(rayBox(o,{x:1,y:0,z:0},box),9);
  assert.equal(rayBox(o,{x:-1,y:0,z:0},box),Infinity);
  assert.equal(rayBox(o,{x:1,y:1,z:0},box),Infinity);
  assert.equal(rayBox({...o,x:10,y:4},{x:0,y:-1,z:0},box),1);
  assert.equal(rayBox({...o,x:10},{x:0,y:0,z:1},box),0);
});
