#!/bin/bash
# One contact sheet of the phone shots. usage: test/sheet.sh <dir>
cd "$1"; ffmpeg -v error -y $(for f in phone-390 phone-mid-390 phone-add-390 phone-search-390 phone-added; do echo -i $f.png; done) -filter_complex "[0][1][2][3][4]hstack=5,scale=1900:-1" phones.png
ffmpeg -v error -y $(for f in phone-320 phone-mid-320 phone-add-320 phone-search-320; do echo -i $f.png; done) -filter_complex "hstack=4,scale=1500:-1" phones-small.png
ffmpeg -v error -y -i mid-zero.png -i mid-ten.png -i mid-year.png -i mid-after.png -filter_complex "[0]scale=960:-1[a];[1]scale=960:-1[b];[2]scale=960:-1[c];[3]scale=960:-1[d];[a][b]hstack[x];[c][d]hstack[y];[x][y]vstack" mids.png
ffmpeg -v error -y -i mid-ten-phone.png -i mid-year-phone.png -i mid-tap-phone.png -filter_complex hstack=3 mid-phones.png
ffmpeg -v error -y -i mid-lift1.png -i mid-lift2.png -i mid-minute.png -i mid-ten.png -filter_complex "[0]scale=960:-1[a];[1]scale=960:-1[b];[2]scale=960:-1[c];[3]scale=960:-1[d];[a][b]hstack[x];[c][d]hstack[y];[x][y]vstack" lift.png
ffmpeg -v error -y -i phone-hues-390.png -i phone-pop-390.png -filter_complex hstack=2,scale=900:-1 hues.png
