# The village map's layout: python3 layout.py [preview]. Writes village-layout.json (and a preview picture)
# beside the art folder; copy the sizes into PIECES in src/art.ts.
# Lays out the village by real heights and the ground's perspective; writes a preview and the TS table.
import json, sys
from PIL import Image, ImageFilter
import numpy as np
from scipy import ndimage
import os
ART=os.path.dirname(os.path.abspath(__file__))
HORIZON=35.0; K=0.092   # height as % of ground height = K * (base - HORIZON) * metres  (fitted to the painted lamp posts)
# name, opens, x, base, metres (height of the thing itself), still
P=[
 ('village-observatory',['toObservatory'],80,47,12,False),
 ('deco-cottage-3',[],38,48,6,False),
 ('village-tower',['toTower'],48,49.5,16,False),
 ('deco-cottage-2',[],31,50,9,False),
 ('village-mine',['toMine'],19,50,6,False),
 ('village-golemyard',['toYard','toCaves'],62,51,6.5,False),
 ('deco-cottage-1',[],22,53,6,False),
 ('village-lab',['toLab'],77,54,7.5,False),
 ('deco-orchard',[],14,57,6,False),
 ('village-wall',['toDefend'],84,58.5,8,False),
 ('village-market',['toMarket'],43,59.5,4,True),
 ('village-tavern',['toTavern'],27,62,8.5,True),
 ('village-forge',['toForge'],69,63.5,8,False),
 ('village-well',[],55,64.5,4,False),
 ('village-mill',['toMill'],17,66.5,8,True),
 ('deco-barrels',[],62,67,1.8,False),
 ('village-road',['toTravel'],79,69,3.5,False),
 ('deco-haycart',[],85,72,2.6,False),
 ('village-dash',['toDash'],60,75,3.2,False),
 ('deco-cottage-4',[],88,79,6.5,False),
 ('folk-water',[],52,66,1.7,False),
 ('folk-baker',[],40,65.5,1.75,False),
 ('folk-cat',[],63.5,67.5,1.3,False),
 ('folk-goat',[],36,71,1.7,False),
 ('folk-chickens',[],31,70,0.7,False),
 ('folk-children',[],48,70,1.35,False),
 ('folk-bench',[],70,70,1.6,False),
 ('folk-horsecart',[],75,76,2.6,False),
]
# how much of each picture's height is the thing itself (the rest is ground patch, smoke or sparkle)
BODY={'village-forge':.82,'village-tower':.9,'village-mill':.75,'village-tavern':.85,'village-market':.8,'village-dash':.75,'village-road':.85,'village-golemyard':.75,'village-lab':.85,'village-wall':.85,'village-well':.85,'village-mine':.7,'village-observatory':.85,'deco-orchard':.9,'deco-haycart':.85}
CROP=(14,28,86,86)  # left, top, right, bottom of the ground shown
rows=[]
for name,opens,x,base,m,still in P:
    im=Image.open(f'{ART}/{name}.webp'); a=im.width/im.height
    body=BODY.get(name,.88 if name.startswith('deco') else .9)
    hp=K*(base-HORIZON)*m/body        # picture height, % of ground height
    w=hp*9/16*a                       # picture width, % of ground width
    rows.append(dict(art=name,opens=opens,x=x,base=base,width=round(w,2),still=still))
if 'preview' in sys.argv:
    g=Image.open(f'{ART}/village-ground.webp').convert('RGBA'); G=g.size
    for r in sorted(rows,key=lambda r:r['base']):
        if r['opens'] and not r['still'] and r['opens'][0] in ('toMine','toObservatory'): continue
        im=Image.open(f"{ART}/{r['art']}.webp").convert('RGBA'); W=int(G[0]*r['width']/100); H=int(W*im.height/im.width)
        im=im.resize((W,H),Image.LANCZOS)
        # contact shadow
        sh=Image.new('RGBA',(W,max(4,H//6)),(0,0,0,0)); sa=np.zeros((sh.height,W),np.float32)
        yy,xx=np.mgrid[0:sh.height,0:W]; d=((xx-W/2)/(W*.45))**2+((yy-sh.height/2)/(sh.height*.45))**2; sa=np.clip(1-d,0,1)*90
        sh.putalpha(Image.fromarray(sa.astype(np.uint8)))
        X=int(G[0]*r['x']/100-W/2); Y=int(G[1]*r['base']/100-H)
        g.alpha_composite(sh,(X,int(G[1]*r['base']/100-sh.height*.6)))
        g.alpha_composite(im,(X,Y))
    c=g.crop((int(G[0]*CROP[0]/100),int(G[1]*CROP[1]/100),int(G[0]*CROP[2]/100),int(G[1]*CROP[3]/100)))
    c.thumbnail((1200,1200)); c.convert('RGB').save(os.path.join(ART,'..','village-preview.jpg'),quality=85)
json.dump(rows,open(os.path.join(ART,'..','village-layout.json'),'w'),indent=1)
