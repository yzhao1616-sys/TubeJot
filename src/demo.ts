import type { OverviewCache, TranscriptCache, Video } from './models';
export const demoVideo: Video = { id:'aircAruvnKk', title:'But what is a neural network?', author:'3Blue1Brown', description:'Demo workspace · Sample notes and captions for exploring TubeJot. Load a video to use your own content.', duration:1140 };
const topics = [
  ['Recognizing handwritten digits', '识别手写数字', 'A visual introduction to the problem: how can a computer recognize a handwritten digit?', '从手写数字出发，直观理解计算机如何学习识别图像。', 0],
  ['The layers of a network', '神经网络的层', 'Neurons hold numbers. Layers turn a grid of pixels into increasingly meaningful representations.', '神经元存储数值，不同的层把像素逐步转换为更有意义的表示。', 162],
  ['Weights and connections', '权重与连接', 'Weighted connections determine how strongly one neuron influences the next layer.', '连接的权重决定一个神经元对下一层的影响程度。', 342],
  ['Learning through examples', '通过样本学习', 'Training adjusts weights and biases to improve the predictions across many examples.', '训练通过调整权重和偏置来改善对大量样本的预测。', 588],
  ['What does the network learn?', '网络究竟学到了什么', 'Look inside the network and consider what its learned representations really mean.', '观察网络内部，思考学习到的表示究竟意味着什么。', 876],
] as const;
export const demoOverview: OverviewCache = {fingerprint:'demo', generatedAt:Date.now(), source:'demo', data:{chapters:topics.map(([title,,summary,,seconds])=>({title, summary,timestamp:`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`,timestampSeconds:seconds})), keyQuotes:[{quote:'Learning is about finding the right weights and biases.',timestamp:'9:48',timestampSeconds:588}],keyMoments:topics.map(t=>t[4])}};
const lines = [
  [0,'Imagine you have a handwritten number. To you, it is immediately recognizable. But how could a computer learn to see the same thing?','想象一个手写数字。对你来说，它一眼就能认出。但计算机如何学会同样的事情？'],
  [26,'This is a simple example of an extraordinarily interesting question: what does it mean for a machine to learn?','这引出了一个非常有趣的问题：机器学习究竟意味着什么？'],
  [58,'The goal is to build up an intuition for the structure of a neural network, one small piece at a time.','我们的目标是从一个个小部分出发，建立对神经网络结构的直觉。'],
  [100,'Each pixel becomes a number between zero and one, describing how bright that part of the image is.','每个像素变成零到一之间的数值，表示图像对应位置的亮度。'],
  [162,'Think of a neuron as a little container for a number. That number is called its activation.','把神经元想象成一个存放数值的小容器，这个数值叫作激活值。'],
  [206,'The first layer has one neuron for every pixel in the image. The last layer has one neuron for every possible digit.','第一层为图像的每个像素设置一个神经元，最后一层为每个可能的数字设置一个神经元。'],
  [255,'Between the input and the output are hidden layers. Their job is to transform the information into something useful.','输入和输出之间是隐藏层，它们负责将信息转换为有用的表示。'],
  [300,'Perhaps one layer can recognize edges, and the next can assemble those edges into more recognizable patterns.','也许一层负责识别边缘，下一层把边缘组合成更容易识别的模式。'],
  [342,'Every connection carries a weight. A positive weight encourages a neuron to become active, while a negative one suppresses it.','每个连接都有权重。正权重促进神经元激活，负权重则抑制激活。'],
  [420,'A bias determines the threshold for activation. Weights and biases together describe the behavior of the entire network.','偏置决定激活阈值，权重和偏置共同描述整个网络的行为。'],
  [505,'The network is a function with thousands of adjustable parameters. The challenge is finding values that actually work.','网络是一个具有数千个可调参数的函数。挑战在于找到真正有效的参数值。'],
  [588,'Learning is about finding the right weights and biases. We start with examples where the correct answer is already known.','学习就是寻找合适的权重和偏置。我们从已知正确答案的样本出发。'],
  [690,'A cost function tells us how far the current prediction is from the desired result. Lower cost means better predictions.','损失函数告诉我们当前预测与期望结果之间的差距，损失越低意味着预测越好。'],
  [790,'Small changes to many parameters can gradually improve the network. The process repeats across thousands of examples.','对许多参数做微小调整可以逐步改善网络，这个过程会在数千个样本上重复。'],
  [876,'Looking at learned weights helps us ask a deeper question: what representations has the network actually discovered?','观察学习到的权重有助于追问：网络究竟发现了什么样的表示？'],
  [990,'A useful mental model is a sequence of transformations, each one making the original input easier to interpret.','一种有用的理解方式是把网络看作连续的变换，每一次都让原始输入更容易解释。'],
  [1080,'In the next lesson we will look at the mathematics of learning, and how these parameters can be adjusted automatically.','下一课我们将了解学习背后的数学，以及如何自动调整这些参数。'],
] as const;
export const demoTranscript: TranscriptCache = {raw:lines.map(([start,text],i)=>({start,text,duration:(lines[i+1]?.[0]||1140)-start})),segments:lines.map(([start,text],i)=>({id:`demo-${i}`,start,end:lines[i+1]?.[0]||1140,text})),language:'en',version:'demo',fetchedAt:Date.now()};
export const demoTranslations = Object.fromEntries([...lines.map((line,i)=>[`demo-${i}`,line[2]]), ...topics.flatMap((t,i)=>[[`chapter-${i}-title`,t[1]],[`chapter-${i}-summary`,t[3]]])]);
export const demoNote = `# But what is a neural network?\n\nA visual journey from pixels to predictions.\n\n## [0:00](https://www.youtube.com/watch?v=aircAruvnKk) Recognizing handwritten digits\n\nThe interesting question: how do you teach a computer something that feels effortless to us?\n\n## [2:42](https://www.youtube.com/watch?v=aircAruvnKk&t=162s) The layers of a network\n\nA neuron holds a number. A layer holds a representation.\n\n- Input → the brightness of each pixel\n- Hidden layers → increasingly useful patterns\n- Output → confidence for each possible digit\n\n==Think in transformations, not just connections.==\n\n## [5:42](https://www.youtube.com/watch?v=aircAruvnKk&t=342s) Weights and connections\n\n> [!quote] Transcript · [5:42–7:00](https://www.youtube.com/watch?v=aircAruvnKk&t=342s)\n> Every connection carries a weight. A positive weight encourages a neuron to become active, while a negative one suppresses it.\n\n## [9:48](https://www.youtube.com/watch?v=aircAruvnKk&t=588s) Learning through examples\n\n\n## [14:36](https://www.youtube.com/watch?v=aircAruvnKk&t=876s) What does the network learn?\n\n`;
