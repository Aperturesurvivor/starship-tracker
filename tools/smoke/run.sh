#!/bin/zsh
# Makes public/smoke from the fluid simulation (about 4 minutes on an Apple M4).
# Needs Python with taichi, numpy, scipy and pillow: PY=path/to/python ./run.sh
cd "$(dirname "$0")"; PY=${PY:-python3}; W=$(mktemp -d); OUT=../../public/smoke
H=2 T1=2.42 SAVE=-4.2,-3.4,-2.6,-2.2,-1.8,-1.4,-1,-.7,-.4,-.1,.2,.5,.8,1.1,1.4,1.7,2,2.4 LAST=$W/a.npz $PY sim.py $W/m
H=3 K=1.5 T0=2.425 T1=8.02 DT=.03 INIT=$W/a.npz SAVE=2.9,3.4,3.9,4.5,5.2,6,7,8 LAST=$W/b.npz $PY sim.py $W/m
H=5 K=2.5 T0=8.025 T1=30.1 DT=.07 INIT=$W/b.npz SAVE=9.2,10.5,12,13.5,15.5,18,21,25,30 $PY sim.py $W/m
for i in 0 1 2; do $PY bake.py $W/m $OUT $i 3 & done; wait; echo "Work files: $W"
