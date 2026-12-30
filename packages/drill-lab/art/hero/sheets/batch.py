import sys
exec(open('/tmp/sheet/figs2.py').read().split("if __name__")[0])
L="""9b0a4455 weapons2
a2e0df42 weapons3
fc27c96b shields1
f937e9d4 items1
e3a55b53 outfits1
ae376557 items2
5fce468b outfits2
feb38d02 items3
951096b0 outfits3
0160b4f4 items4
32999a87 shields2
8aa99f35 outfits4
3945d5b5 weapons4
3dac54c8 outfits5
d090e807 weapons5
e3bbba7f outfits6
0caf54ca weapons6
3ac2d67a outfits7
b64f4e44 weapons7
457f95f3 outfits8""".split('\n')
for line in L:
    f,n=line.split(); a=load(f'/mnt/user-data/uploads/{f}-image.jpg'); h,w=a.shape[:2]
    cols,rows=(4,2) if w/h>1.75 else (3,2)
    run(f,n,cols,rows)
