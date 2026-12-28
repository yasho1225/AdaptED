"""Which of the 85 simulated steps become pictures. The count matches FRAMES in opening-frames.ts."""
COUNT = 56
WANTED = [round(i * 84 / (COUNT - 1)) for i in range(COUNT)]
