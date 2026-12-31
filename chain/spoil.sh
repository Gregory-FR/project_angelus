#!/bin/sh
# Makes a clean film look like a bad webcam: tilted, soft, dim, noisy, squashed.   spoil.sh in.mp4 out.mp4 [1|2|3]
case ${3:-1} in
1) V="perspective=x0=60:y0=30:x1=W-90:y1=10:x2=-40:y2=H+30:x3=W+50:y3=H+20:sense=destination,eq=brightness=-0.03:contrast=0.92:saturation=0.85,noise=alls=9:allf=t"; Q=27;;
2) V="perspective=x0=220:y0=80:x1=W-240:y1=60:x2=-60:y2=H+20:x3=W+60:y3=H+10:sense=destination,scale=1280:720,gblur=0.6,eq=brightness=-0.06:contrast=0.85:saturation=0.7:gamma_b=0.85,vignette=PI/5,noise=alls=14:allf=t"; Q=29;;
3) V="perspective=x0=330:y0=140:x1=W-330:y1=120:x2=-60:y2=H+20:x3=W+60:y3=H+10:sense=destination,scale=960:540,gblur=0.7,scale=1280:720,eq=brightness=0.05:contrast=0.75:saturation=0.6,vignette=PI/4.5,noise=alls=18:allf=t"; Q=32;;
esac
ffmpeg -v error -y -i "$1" -vf "$V" -c:v libx264 -preset veryfast -crf $Q -c:a copy "$2"
