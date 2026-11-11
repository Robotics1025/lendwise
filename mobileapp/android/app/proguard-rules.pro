# ML Kit text recognition ships optional script recognisers (Chinese, Devanagari, Japanese,
# Korean) that LendWise does not bundle; Latin only is used to read the National ID.
-dontwarn com.google.mlkit.vision.text.chinese.**
-dontwarn com.google.mlkit.vision.text.devanagari.**
-dontwarn com.google.mlkit.vision.text.japanese.**
-dontwarn com.google.mlkit.vision.text.korean.**
