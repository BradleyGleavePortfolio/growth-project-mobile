#!/usr/bin/env bash
# Throwaway. look.sh <name> <out folder>: what every thread of the app does right now, its class, and who uses the machine
pid=$(pgrep -f 'TGPFitness.app/TGPFitness' | head -1); [ -n "$pid" ] || { echo "no app"; exit 0; }
{ date; echo "app $pid"; sudo ps -M -p "$pid" | cut -c1-110; top -l 2 -n 14 -o cpu -stats pid,command,cpu,threads,state | tail -24; } > "$2/$1.ps.txt" 2>&1
sudo sample "$pid" 3 -mayDie -file "$2/$1.sample.txt" > /dev/null 2>&1; sudo chmod a+r "$2/$1.sample.txt" 2> /dev/null; echo "looked: $1"
