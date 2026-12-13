#!/bin/bash
# Print the RMS level of each frequency band of an audio file (dB), to check the mix balance without listening.
F=$1
for spec in "lowpass=f=150" "highpass=f=150,lowpass=f=500" "highpass=f=500,lowpass=f=2000" "highpass=f=2000,lowpass=f=6000" "highpass=f=6000"; do
  v=$(ffmpeg -nostats -i "$F" -af "$spec,astats=measure_overall=RMS_level:measure_perchannel=none" -f null - 2>&1 | grep -m1 "RMS level" | sed 's/.*RMS level dB: //')
  printf "%-40s %6.1f dB\n" "$spec" "$v"
done
echo -n "integrated: "; ffmpeg -nostats -i "$F" -af "ebur128=peak=true" -f null - 2>&1 | grep -A12 "Summary" | grep -E "I:" | sed 's/.*I: *//'
